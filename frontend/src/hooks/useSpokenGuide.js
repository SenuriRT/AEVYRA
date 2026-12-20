import { useCallback, useEffect, useRef, useState } from 'react'
import { speak, speechSupported, stopSpeaking } from '../services/speech.js'

const BREATH_MS = 250 // silence before and after a sentence
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

// Optional voice that describes each observation after it has been heard. The player stops the music first, so the
// voice and the sound never overlap. Off by default, because screen readers already announce the written description.
export function useSpokenGuide() {
  const [enabled, setEnabledState] = useState(false)
  const on = useRef(false)
  const request = useRef(0)

  const stop = useCallback(() => {
    request.current++ // also cancels a sentence that is about to start
    stopSpeaking()
  }, [])

  const setEnabled = useCallback(value => {
    on.current = value
    setEnabledState(value)
    if (!value) stop()
  }, [stop])
  const isOn = useCallback(() => on.current, [])
  const say = useCallback(async text => {
    const mine = ++request.current
    await wait(BREATH_MS)
    if (request.current !== mine) return
    await speak(text)
    await wait(BREATH_MS)
  }, [])

  useEffect(() => stop, [stop])
  return { supported: speechSupported, enabled, setEnabled, isOn, say, stop }
}
