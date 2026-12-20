import * as Tone from 'tone'
import { beatSeconds, eventsAtBeat, midiToHz } from '../mappings/referenceProfiles.js'
import { createDustBuffer, DustGrains } from './DustGrains.js'
import { GRAIN_RELEASE } from './dust.js'
import { NoteVoices, TRANSITION_FADE } from './NoteVoices.js'
import { BASS_CUT, CHORUS, CONTROL_RAMP, HIGHPASS_Q, LAYER_Q, mixes, OUTPUT_TRIM, patches, PICKUP, RETRACE, roomImpulse } from './patches.js'
import { sweepPan } from '../playback/schedule.js'

// The aerosols dust texture can be switched off here (the score and mapping stay untouched).
const DUST_ENABLED = true
const LOOKAHEAD = 0.080
const START_DELAY = TRANSITION_FADE + 0.02 // from resume() until the score starts

function makeImpulse(context, seconds) {
  const channels = roomImpulse(seconds, context.sampleRate)
  const buffer = context.createBuffer(2, channels[0].length, context.sampleRate)
  channels.forEach((data, channel) => buffer.copyToChannel(data, channel))
  return buffer
}

function makeSynth(context, { type, envelope, fm }) {
  return fm
    ? new Tone.FMSynth({
      context, harmonicity: fm.ratio, modulationIndex: fm.index, oscillator: { type }, modulation: { type: 'sine' },
      envelope, modulationEnvelope: fm.envelope,
    })
    : new Tone.Synth({ context, oscillator: { type }, envelope })
}

export class GeneratedAudioEngine {
  constructor(kind, mode, { duration = Infinity, offset = 0, speed = 1, controlsAt, scanAt, onEnd, onError, haptics } = {}) {
    this.context = Tone.getContext()
    this.scanAt = scanAt // scanner progress (0..1) at a score position; the sound travels left to right with it
    this.haptics = this.context.isOffline ? undefined : haptics // optional phone vibration that follows the notes
    this.kind = kind
    this.mode = mode
    this.duration = duration
    this.speed = speed
    this.beat = beatSeconds(kind)
    this.controlsAt = controlsAt
    this.onEnd = onEnd
    this.onError = onError
    this.position = offset
    this.resetBeat()
    this.layers = {}
    this.mutedVoices = new Set() // voices switched off from the "Sound layers" panel
    this.nodes = []

    try {
      this.output = this.own(new Tone.Gain(0))
      this.limiter = this.own(new Tone.Limiter(-3)).toDestination()
      this.analyser = this.own(new Tone.Analyser('waveform', 1024))
      // Laptop and phone speakers cannot play deep bass; it only rattles and distorts them. Cut what no
      // small speaker can reproduce (below about 75 Hz, gently) so it cannot eat headroom or buzz.
      this.bassCut = this.own(new Tone.Filter({ ...BASS_CUT, type: 'highpass', rolloff: -12 }))
      this.output.chain(this.bassCut, this.limiter)
      this.limiter.connect(this.analyser)

      if (mode === 'reference') {
        this.own(new Tone.Oscillator('D3', 'sine')).connect(this.output).start()
        return
      }

      // The dry mix passes through one stereo sweep that follows the scanner line. The room reverb below
      // stays centred, so the sound moves across a steady space.
      this.sweep = this.own(new Tone.Panner(0)).connect(this.output)
      this.level = this.own(new Tone.Gain(0)).connect(this.sweep)
      const movement = kind === 'aerosols' ? this.own(new Tone.Chorus({
        ...CHORUS, spread: 180, feedback: 0,
      })).connect(this.level).start() : null
      const dustBuffer = kind === 'aerosols' && DUST_ENABLED ? createDustBuffer(this.context) : null
      const mix = mixes[kind]
      const room = this.own(new Tone.Convolver({ url: makeImpulse(this.context, mix.decay), normalize: false }))
      const reflections = this.own(new Tone.Gain(mix.reverb))
      this.level.chain(room, reflections, this.output)
      for (const [name, patch] of Object.entries(patches[kind])) {
        if (patch.grains && !DUST_ENABLED) continue
        const filter = this.own(new Tone.Filter({ frequency: 1200, type: 'lowpass', Q: LAYER_Q }))
        const pan = this.own(new Tone.Panner(0))
        const gain = this.own(new Tone.Gain(1))
        filter.chain(gain, pan, patch.movement ? movement : this.level)
        const input = patch.highpass
          ? this.own(new Tone.Filter({ frequency: patch.highpass, type: 'highpass', Q: HIGHPASS_Q })).connect(filter)
          : filter
        let makeVoice
        let release
        if (patch.grains) {
          makeVoice = output => new DustGrains(this.context, dustBuffer, output)
          release = GRAIN_RELEASE
        } else {
          makeVoice = output => makeSynth(this.context, patch.synth).connect(output)
          release = Math.max(patch.synth.envelope.release, patch.synth.fm?.envelope.release ?? 0)
        }
        const voices = this.own(new NoteVoices(this.context, input, patch.limit, makeVoice, release))
        this.layers[name] = { voices, filter, pan, gain, patch }
      }
    } catch (error) {
      this.dispose()
      throw error
    }
  }

  own(node) {
    this.nodes.push(node)
    return node
  }

  elapsed(now = this.context.currentTime) {
    return this.position + (this.startedAt == null ? 0 : Math.max(0, now - this.startedAt) * this.speed)
  }

  // Sound leaves the speaker a moment after it is rendered.
  get outputDelay() {
    const { outputLatency, baseLatency } = this.context.rawContext ?? {}
    return outputLatency || baseLatency || 0
  }

  // The score position being heard right now. The image, scanner and timeline follow this one.
  audible(now = this.context.currentTime) {
    if (this.startedAt == null) return this.position
    const delay = this.context.isOffline ? 0 : this.outputDelay
    return Math.max(this.heardFrom, this.position + (now - delay - this.startedAt) * this.speed)
  }

  controlsFor(position) {
    return this.controlsAt ? this.controlsAt(position) : this.controls
  }

  apply(controls, now = this.context.currentTime) {
    if (this.mode !== 'changing' || this.controls === controls) return
    const recovering = !this.controls && controls && this.startedAt != null
    this.controls = controls
    this.level.gain.rampTo(controls?.gain ?? 0, controls ? CONTROL_RAMP : 0.12, now)
    if (!controls) {
      this.updateOutput()
      this.release(now)
      return
    }
    for (const [name, { filter, pan, gain, patch }] of Object.entries(this.layers)) {
      filter.frequency.rampTo(patch.cutoff(controls), CONTROL_RAMP, now)
      pan.pan.rampTo(patch.pan?.(controls) ?? 0, CONTROL_RAMP, now)
      gain.gain.rampTo(this.mutedVoices.has(name) ? 0 : patch.gain?.(controls) ?? 1, CONTROL_RAMP, now)
    }
    if (recovering) {
      this.updateOutput()
      this.restoreSustain(now + LOOKAHEAD)
    }
  }

  // Switches one voice on or off with a short fade, so listeners can hear what each layer adds.
  setVoiceMuted(name, muted) {
    if (muted) this.mutedVoices.add(name)
    else this.mutedVoices.delete(name)
    const layer = this.layers[name]
    if (!layer || !this.controls) return
    layer.gain.gain.rampTo(muted ? 0 : layer.patch.gain?.(this.controls) ?? 1, 0.15)
  }

  setMuted(muted) {
    this.muted = muted
    this.haptics?.setMuted(muted)
    this.updateOutput()
  }

  setSpeed(speed) {
    if (!Number.isFinite(speed) || speed <= 0) return
    const now = this.context.currentTime
    this.position = this.elapsed(now)
    if (this.startedAt != null) this.startedAt = Math.max(now, this.startedAt)
    this.speed = speed
  }

  seek(position) {
    const playing = this.startedAt != null
    if (playing) this.pause()
    this.position = position
    this.resetBeat()
    if (playing) this.resume()
  }

  updateOutput() {
    const gain = this.mode === 'reference' ? 0.10 : mixes[this.kind].gain * OUTPUT_TRIM
    const active = this.startedAt != null && !this.muted && (this.mode === 'reference' || this.controls)
    const now = this.context.currentTime
    this.output.gain.rampTo(active ? gain : 0, TRANSITION_FADE, active ? Math.max(now, this.startedAt) : now)
  }

  // Keeps the stereo position matched to the scanner line. Called every tick; each call schedules the pan
  // for a moment slightly ahead, so the automation is smooth even if the page stutters.
  sweepTo(now) {
    if (!this.scanAt || !this.sweep) return
    const t = now + LOOKAHEAD
    if (t < this.sweepHoldUntil) return // the sweep is flying back to the left; do not interrupt it
    const position = this.position + (t - this.startedAt) * this.speed
    const progress = this.scanAt(position)
    if (!Number.isFinite(progress)) return
    const target = sweepPan(progress)
    const pan = this.sweep.pan
    if (this.lastProgress === undefined) {
      pan.cancelScheduledValues(now)
      pan.setValueAtTime(target, Math.max(now, this.startedAt))
    } else if (progress < this.lastProgress - 0.5) {
      // The next frame began: glide back to the left instead of jumping, which would click.
      pan.linearRampToValueAtTime(target, t + RETRACE)
      this.sweepHoldUntil = t + RETRACE
    } else {
      pan.linearRampToValueAtTime(target, t)
    }
    this.lastProgress = progress
  }

  resume() {
    if (this.startedAt != null || this.disposed) return
    this.lastProgress = undefined
    this.sweepHoldUntil = 0
    this.apply(this.controlsFor(this.position))
    this.startedAt = this.context.currentTime + START_DELAY
    this.heardFrom = this.position
    this.updateOutput()
    if (this.position > 0) this.restoreSustain(this.startedAt)
    this.scheduleTick()
  }

  scheduleTick() {
    this.tick()
    if (this.startedAt == null || this.disposed) return
    const advance = () => {
      this.timer = undefined
      try { this.scheduleTick() } catch (error) { this.onError?.(error) }
    }
    this.timer = this.context.isOffline ? this.context.setTimeout(advance, 0.016) : setTimeout(advance, 16)
  }

  cancelTick() {
    if (this.timer === undefined) return
    if (this.context.isOffline) this.context.clearTimeout(this.timer)
    else clearTimeout(this.timer)
    this.timer = undefined
  }

  resetBeat() {
    this.nextBeat = Math.max(0, Math.ceil((this.position - PICKUP) / this.beat))
  }

  pause() {
    this.position = this.audible()
    this.resetBeat()
    this.startedAt = null
    this.updateOutput()
    this.cancelTick()
    this.release()
    this.sweep?.pan.cancelAndHoldAtTime(this.context.currentTime)
    this.haptics?.cancel()
  }

  release(now = this.context.currentTime) {
    for (const { voices } of Object.values(this.layers)) voices.cut(now)
  }

  // `feel` is false when held notes are only being restored after a pause or seek: they sound again, but are not new hits.
  play(event, time, seconds = event.seconds, feel = true) {
    const layer = this.layers[event.voice]
    if (!layer || this.mutedVoices.has(event.voice)) return // layer switched off (DUST_ENABLED or the layers panel)
    const { voices } = layer
    const hold = seconds / this.speed
    if (feel) this.haptics?.note(this.kind, event, time)
    if (event.grainSeed !== undefined) {
      voices.play(event.grainSeed, time, hold, event.velocity)
      return
    }
    for (const note of event.notes) voices.play(midiToHz(note), time, hold, event.velocity)
  }

  restoreSustain(time) {
    const position = this.elapsed()
    const beat = Math.min(this.nextBeat - 1, Math.floor((position - PICKUP) / this.beat))
    const restored = new Set()
    for (let i = beat; i >= Math.max(0, beat - 19); i--) {
      const at = PICKUP + i * this.beat
      for (const event of eventsAtBeat(this.kind, this.controlsFor(at) ?? this.controls, i)) {
        const remaining = at + event.seconds - position
        if (event.hold && remaining > 0.15 && !restored.has(event.voice)) {
          this.play(event, time, remaining, false)
          restored.add(event.voice)
        }
      }
    }
  }

  tick() {
    const now = this.context.currentTime
    const position = this.elapsed(now)
    if (position >= this.duration) {
      this.pause()
      this.onEnd?.()
      return
    }
    if (this.mode === 'reference') return
    this.apply(this.controlsFor(position), now)
    const horizon = this.position + (now + LOOKAHEAD - this.startedAt) * this.speed
    // Skip missed beats if the browser or audio device has been suspended.
    const first = Math.max(this.position, position - 0.12)
    this.nextBeat = Math.max(this.nextBeat, Math.ceil((first - PICKUP) / this.beat))
    while (PICKUP + this.nextBeat * this.beat <= horizon && PICKUP + this.nextBeat * this.beat < this.duration) {
      const beat = this.nextBeat++
      const at = PICKUP + beat * this.beat
      const time = Math.max(now, this.startedAt + (at - this.position) / this.speed)
      for (const event of eventsAtBeat(this.kind, this.controlsFor(at), beat)) this.play(event, time)
    }
    this.sweepTo(now)
    // The audio output delay is subtracted so the buzz meets the sound instead of leading it.
    this.haptics?.flush(now, this.outputDelay)
  }

  stop() {
    if (this.disposed || this.stopTimer) return
    this.pause()
    this.stopTimer = this.context.setTimeout(() => this.dispose(), TRANSITION_FADE + 0.015)
  }

  dispose() {
    this.disposed = true
    this.cancelTick()
    if (this.stopTimer) this.context.clearTimeout(this.stopTimer)
    for (const node of this.nodes.reverse()) node.dispose()
    this.nodes.length = 0
  }
}
