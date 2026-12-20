import { useCallback, useEffect, useRef, useState } from 'react'
import { start as unlockAudio } from 'tone'
import { GeneratedAudioEngine } from '../audio/GeneratedAudioEngine.js'
import { isPrepared, PreparedAudioEngine, warmUp } from '../audio/PreparedAudioEngine.js'
import { configureAudioContext } from '../audio/audioContext.js'
import { hapticPlayer } from '../haptics/HapticPlayer.js'
import { mapReferenceFrame } from '../mappings/referenceProfiles.js'
import { soundLayers } from '../mappings/soundLayers.js'

// The explorer and comparison have independent controls and share one audio owner.
let activeSession

const voicesOf = (kind, layers) => [...layers].flatMap(layer => soundLayers[kind]?.[layer]?.voices ?? [])

export function useExclusiveSonification() {
  const session = useRef()
  const mutedRef = useRef(false)
  const layersRef = useRef(new Set()) // layers switched off in the panel; they stay off when another story starts
  const [mutedLayers, setMutedLayers] = useState([])
  const [status, setStatus] = useState('idle')
  const [muted, setMutedState] = useState(false)
  const [error, setError] = useState('')
  const [analyser, setAnalyser] = useState(null)

  const stop = useCallback(() => session.current?.cancel(), [])
  const elapsed = useCallback(() => session.current?.engine?.audible() ?? 0, [])

  const setMuted = useCallback(value => {
    mutedRef.current = Boolean(value)
    setMutedState(mutedRef.current)
    session.current?.engine?.setMuted(mutedRef.current)
  }, [])

  const toggleLayer = useCallback((kind, layer) => {
    const muted = !layersRef.current.has(layer)
    if (muted) layersRef.current.add(layer)
    else layersRef.current.delete(layer)
    setMutedLayers([...layersRef.current])
    for (const voice of soundLayers[kind]?.[layer]?.voices ?? []) session.current?.engine?.setVoiceMuted(voice, muted)
  }, [])

  const start = useCallback(async (mode, frame, kind, options = {}) => {
    stop()
    activeSession?.cancel('interrupted')
    setError('')
    setStatus('loading')

    const entry = {
      speed: options.speed,
      cancel(reason) {
        if (session.current !== entry) return
        const position = entry.engine?.audible()
        session.current = undefined
        if (activeSession === entry) activeSession = undefined
        entry.engine?.stop()
        if (reason === 'unmount') return
        setAnalyser(null)
        setStatus('idle')
        if (reason === 'interrupted') options.onInterrupt?.(position)
      },
    }
    session.current = activeSession = entry
    function fail(cause) {
      if (session.current !== entry) return
      entry.cancel('interrupted')
      setError(cause instanceof Error ? cause.message : 'Unable to start audio.')
    }

    try {
      configureAudioContext()
      await unlockAudio()
      if (session.current !== entry) return false
      const controls = mode === 'changing' ? mapReferenceFrame(kind, frame) : undefined
      const engineOptions = {
        duration: options.duration,
        offset: options.offset,
        speed: entry.speed,
        controlsAt: options.controlsAt,
        scanAt: options.scanAt,
        haptics: hapticPlayer,
        holdAfter: options.holdAfter,
        onHold: options.onHold,
        onEnd() {
          entry.cancel()
          options.onEnd?.()
        },
        onError: fail,
      }
      if (isPrepared(mode)) {
        const engine = await PreparedAudioEngine.create(kind, { ...engineOptions, controls, mutedVoices: voicesOf(kind, layersRef.current) })
          .catch(cause => { console.warn('Could not prepare the music; playing it live instead.', cause) })
        if (session.current !== entry) {
          engine?.stop()
          return false
        }
        entry.engine = engine
        // Choices made while the music was being prepared.
        if (engine && entry.speed) engine.setSpeed(entry.speed)
      }
      if (!entry.engine) {
        entry.engine = new GeneratedAudioEngine(kind, mode, engineOptions)
        if (controls) entry.engine.apply(controls)
      }
      entry.engine.setMuted(mutedRef.current)
      const off = voicesOf(kind, layersRef.current)
      for (const voice of voicesOf(kind, Object.keys(soundLayers[kind] ?? {}))) entry.engine.setVoiceMuted(voice, off.includes(voice))
      entry.engine.resume()
      setAnalyser(entry.engine.analyser)
      setStatus('playing')
      return true
    } catch (cause) {
      fail(cause)
      return false
    }
  }, [stop])

  // Gets the beginning ready before Play is pressed. Only a head start, so a failure here is ignored.
  const prepare = useCallback((mode, kind, options) => {
    if (!isPrepared(mode)) return
    configureAudioContext()
    warmUp(kind, { ...options, mutedVoices: voicesOf(kind, layersRef.current) }).catch(() => {})
  }, [])

  const pause = useCallback(() => {
    session.current?.engine?.pause()
    setStatus('paused')
  }, [])

  const seek = useCallback(position => session.current?.engine?.seek(position), [])
  const setSpeed = useCallback(speed => {
    const entry = session.current
    if (!entry) return
    entry.speed = speed
    entry.engine?.setSpeed(speed)
  }, [])

  const resume = useCallback(() => {
    const engine = session.current?.engine
    if (!engine) return false
    engine.resume()
    setStatus('playing')
    return true
  }, [])

  useEffect(() => () => session.current?.cancel('unmount'), [])

  return {
    prepare, start, stop, pause, resume, elapsed, seek, setSpeed, status,
    playing: status === 'playing', muted, setMuted, error, analyser, mutedLayers, toggleLayer,
  }
}
