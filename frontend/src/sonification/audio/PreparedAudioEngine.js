import * as Tone from 'tone'
import { beatSeconds, eventsAtBeat } from '../mappings/referenceProfiles.js'
import { PieceCache, writePlan } from '../playback/score.js'
import { TRANSITION_FADE } from './NoteVoices.js'
import { PICKUP } from './patches.js'
import { LEAD_IN } from './render.js'

// Creating every note while it plays crackles whenever a device falls behind. So the music is calculated from the data
// first, in a background worker, and then played like an ordinary sound file.
export const isPrepared = mode => mode === 'changing'

// One rate everywhere, so every device prepares the same samples. Most devices play at 48 kHz without converting.
const RATE = 48000
const TICK_MS = 16
const LOOKAHEAD = 0.080
const HOLD_FADE = 0.30 // how gently the music steps back for the spoken guide
const SETTLE_MS = 120 // groups quick setting changes into one preparation
const pieces = new PieceCache(5) // the longest, at half speed, takes about 21 MB

let worker
let lastId = 0
const jobs = new Map()

function calculate(plan) {
  if (!worker) {
    worker = new Worker(new URL('./renderWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data: { id, channels, error } }) => {
      const job = jobs.get(id)
      jobs.delete(id)
      if (error) job.reject(new Error(error))
      else job.resolve(channels)
    }
    worker.onerror = () => {
      worker.terminate()
      worker = undefined
      for (const job of jobs.values()) job.reject(new Error('The music could not be prepared.'))
      jobs.clear()
    }
  }
  return new Promise((resolve, reject) => {
    jobs.set(++lastId, { resolve, reject })
    worker.postMessage({ id: lastId, plan, rate: RATE })
  })
}

// Everything that shapes the music: data, speed, scanner and the layers that are switched on.
function describe(kind, { controls, controlsAt = () => controls, scanAt, duration, speed = 1, mutedVoices = [] }) {
  const muted = [...mutedVoices]
  const plan = writePlan({ kind, duration, speed, controlsAt, scanAt, muted })
  return { key: JSON.stringify(plan), plan, speed, muted }
}

async function load({ key, plan, ...piece }) {
  const buffer = await pieces.get(key, async () => {
    const channels = await calculate(plan)
    const buffer = Tone.getContext().createBuffer(2, channels[0].length, RATE)
    channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel))
    return buffer
  })
  return { ...piece, key, buffer }
}

// Prepares a piece before it is asked for, so Play can answer at once.
export const warmUp = (kind, options) => load(describe(kind, options))

// Plays a prepared piece. Offers the same controls as GeneratedAudioEngine. A new speed, region or set of layers needs
// a new piece: the current one keeps playing until that is ready, then the two crossfade.
export class PreparedAudioEngine {
  static async create(kind, options) {
    return new PreparedAudioEngine(kind, await load(describe(kind, options)), options)
  }

  constructor(kind, piece, { controls, controlsAt = () => controls, scanAt, duration, offset = 0, mutedVoices = [], haptics, holdAfter, onHold, onEnd, onError }) {
    // holdAfter(position) may name a later position where the music waits until onHold(position) has finished.
    Object.assign(this, { kind, piece, controlsAt, scanAt, duration, haptics, holdAfter, onHold, onEnd, onError })
    this.wantedKey = piece.key
    this.wantedSpeed = piece.speed
    this.mutedVoices = new Set(mutedVoices)
    this.context = Tone.getContext()
    this.beat = beatSeconds(kind)
    this.position = offset
    this.heardFrom = offset
    this.limiter = new Tone.Limiter(-3).toDestination()
    this.output = new Tone.Gain(1).connect(this.limiter)
    this.analyser = new Tone.Analyser('waveform', 1024)
    this.limiter.connect(this.analyser)
    this.resetBeat()
  }

  get speed() {
    return this.piece.speed
  }

  // Prepares the music again if anything that shapes it has changed, then moves over to it.
  refresh() {
    clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(async () => {
      const wanted = describe(this.kind, { ...this, speed: this.wantedSpeed })
      this.wantedKey = wanted.key
      if (wanted.key === this.piece.key) return
      try {
        const piece = await load(wanted)
        if (!this.disposed && this.wantedKey === piece.key) this.change(piece)
      } catch (error) {
        if (!this.disposed) this.onError?.(error)
      }
    }, SETTLE_MS)
  }

  change(piece) {
    if (this.startedAt == null) {
      this.piece = piece
      return
    }
    const now = this.context.currentTime
    const at = Math.max(now + 0.02, this.startedAt)
    this.heardFrom = this.audible(now)
    this.position = this.elapsed(at)
    this.startedAt = at
    this.stopSource(at)
    this.piece = piece
    this.startSource()
    this.holdEnd = undefined
    this.haptics?.cancel()
    this.resetBeat()
  }

  elapsed(now = this.context.currentTime) {
    return this.position + (this.startedAt == null ? 0 : Math.max(0, now - this.startedAt) * this.speed)
  }

  // Sound leaves the speaker a moment after it is rendered.
  get outputDelay() {
    const { outputLatency, baseLatency } = this.context.rawContext ?? {}
    return outputLatency || baseLatency || 0
  }

  // The position being heard right now. The image, scanner and timeline follow this one.
  audible(now = this.context.currentTime) {
    if (this.startedAt == null) return this.position
    const heard = Math.max(this.heardFrom, this.position + (now - this.outputDelay - this.startedAt) * this.speed)
    return this.holdEnd === undefined ? heard : Math.min(heard, this.holdEnd)
  }

  startSource() {
    const source = new Tone.ToneBufferSource({
      url: this.piece.buffer, fadeIn: TRANSITION_FADE, fadeOut: TRANSITION_FADE,
      // A handler also makes Tone dispose the source once it has ended.
      onended: () => { if (this.source === source) this.source = undefined },
    }).connect(this.output)
    source.start(this.startedAt, LEAD_IN + this.position / this.speed)
    this.source = source
  }

  stopSource(time = this.context.currentTime) {
    this.source?.stop(time)
    this.source = undefined
  }

  resetBeat() {
    this.nextBeat = Math.max(0, Math.ceil((this.position - PICKUP) / this.beat))
  }

  resume() {
    if (this.startedAt != null || this.disposed) return
    this.holding = undefined
    this.holdEnd = undefined
    this.startedAt = this.context.currentTime + 0.02
    this.heardFrom = this.position
    this.startSource()
    this.refresh()
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  pause() {
    this.holding = undefined
    if (this.startedAt == null) return
    this.position = this.audible()
    this.startedAt = null
    this.resetBeat()
    this.stopSource()
    clearInterval(this.timer)
    this.haptics?.cancel()
  }

  seek(position) {
    const playing = this.startedAt != null || this.holding
    if (playing) this.pause()
    this.position = position
    this.resetBeat()
    if (playing) this.resume()
  }

  setSpeed(speed) {
    if (!Number.isFinite(speed) || speed <= 0) return
    this.wantedSpeed = speed
    this.refresh()
  }

  setVoiceMuted(name, muted) {
    if (muted) this.mutedVoices.add(name)
    else this.mutedVoices.delete(name)
    this.refresh()
  }

  setMuted(muted) {
    this.haptics?.setMuted(muted)
    this.output.gain.rampTo(muted ? 0 : 1, TRANSITION_FADE)
  }

  // Fades the music out at the end of an observation, lets onHold() speak in the silence, then carries on.
  checkHold(now) {
    if (this.holdEnd === undefined) {
      const end = this.holdAfter?.(this.audible(now))
      if (end == null) return
      const fadeAt = this.startedAt + (end - this.position) / this.speed - HOLD_FADE
      if (now + LOOKAHEAD < fadeAt) return
      if (this.source) this.source.fadeOut = HOLD_FADE
      this.stopSource(Math.max(now, fadeAt))
      this.holdEnd = end - 0.001 // still this observation, so the picture stays while it is described
    }
    if (this.audible(now) >= this.holdEnd) void this.hold()
  }

  async hold() {
    const turn = {}
    const end = this.holdEnd
    this.pause()
    this.holding = turn
    this.position = end
    try { await this.onHold?.(end) } catch { /* the guide is optional; the music goes on */ }
    if (this.holding !== turn || this.disposed) return // paused, moved or stopped meanwhile
    this.position = end + 0.001
    if (this.position >= this.duration) {
      this.holding = undefined
      this.onEnd?.()
    } else {
      this.resetBeat()
      this.resume()
    }
  }

  // The music plays by itself. This only watches for the end and a new region, and sends the vibration.
  tick() {
    const now = this.context.currentTime
    const position = this.elapsed(now)
    this.checkHold(now)
    if (this.startedAt == null) return
    if (this.holdEnd === undefined && this.audible(now) >= this.duration) {
      this.pause()
      this.onEnd?.()
      return
    }
    if (position >= this.duration) return // the last moments are still on their way to the speaker
    const controls = this.controlsAt(position)
    if (controls !== this.seenControls) {
      this.seenControls = controls
      this.refresh()
    }
    if (this.haptics) this.vibrate(now, position)
  }

  vibrate(now, position) {
    const horizon = position + LOOKAHEAD * this.speed
    this.nextBeat = Math.max(this.nextBeat, Math.ceil((Math.max(this.position, position - 0.12) - PICKUP) / this.beat))
    while (PICKUP + this.nextBeat * this.beat <= horizon && PICKUP + this.nextBeat * this.beat < this.duration) {
      const beat = this.nextBeat++
      const at = PICKUP + beat * this.beat
      const time = Math.max(now, this.startedAt + (at - this.position) / this.speed)
      for (const event of eventsAtBeat(this.kind, this.controlsAt(at), beat)) {
        if (!this.piece.muted.includes(event.voice)) this.haptics.note(this.kind, event, time)
      }
    }
    // The audio output delay is subtracted so the buzz meets the sound instead of leading it.
    this.haptics.flush(now, this.outputDelay)
  }

  stop() {
    if (this.disposed) return
    this.pause()
    this.disposed = true
    clearTimeout(this.refreshTimer)
    this.context.setTimeout(() => {
      for (const node of [this.output, this.limiter, this.analyser]) node.dispose()
    }, TRANSITION_FADE + 0.05)
  }
}
