import * as Tone from 'tone'
import { BREATH_GAIN, BREATH_Q, dustNoise, GRAIN_FADE_OUT, grainShape } from './dust.js'

export function createDustBuffer(context) {
  const samples = dustNoise(context.sampleRate)
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.copyToChannel(samples, 0)
  return buffer
}

export class DustGrains {
  constructor(context, buffer, destination) {
    this.context = context
    this.buffer = buffer
    this.destination = destination
    this.grains = new Set()
  }

  triggerAttackRelease(seed, hold, time, velocity) {
    const { length, fadeIn, hz, offset } = grainShape(seed, hold)
    const entry = { filters: [] }
    entry.source = new Tone.ToneBufferSource({
      context: this.context, url: this.buffer, fadeIn, fadeOut: GRAIN_FADE_OUT,
    })
    for (const frequency of hz) {
      const filter = new Tone.Filter({ context: this.context, type: 'bandpass', frequency, Q: BREATH_Q })
      entry.source.connect(filter)
      filter.connect(this.destination)
      entry.filters.push(filter)
    }
    this.grains.add(entry)
    entry.source.start(time, offset, length, BREATH_GAIN * velocity)
    // Clean up only after the grain has completely faded out. Offline rendering keeps the graph
    // until it has rendered everything (its timers run ahead of the audio), as NoteVoices does.
    if (this.context.isOffline) return
    const wait = Math.max(0, time - this.context.currentTime) + length + GRAIN_FADE_OUT + 0.1
    entry.timer = this.context.setTimeout(() => this.free(entry), wait)
  }

  free(entry) {
    if (!this.grains.delete(entry)) return
    if (entry.timer !== undefined) this.context.clearTimeout(entry.timer)
    entry.source.dispose()
    for (const filter of entry.filters) filter.dispose()
  }

  dispose() {
    for (const entry of [...this.grains]) this.free(entry)
  }
}
