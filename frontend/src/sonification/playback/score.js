import { beatSeconds, eventsAtBeat, midiToHz } from '../mappings/referenceProfiles.js'
import { mixes, OUTPUT_TRIM, patches, PICKUP } from '../audio/patches.js'

const PER_SECOND = 20

// Writes down everything the renderer needs, as plain data: what the controls are at each moment, which notes play,
// and where the scanner is. Times are in seconds of sound, so the speed is already worked in.
export function writePlan({ kind, duration, speed, controlsAt, scanAt, muted }) {
  const at = position => position / speed
  const count = Math.max(1, Math.ceil(duration * PER_SECOND))
  const samples = Array.from({ length: count }, (_, i) => controlsAt(i / PER_SECOND) ?? null)
  const controls = position => samples[Math.min(count - 1, Math.max(0, Math.floor(position * PER_SECOND + 1e-6)))]
  const heard = Object.entries(patches[kind]).filter(([name]) => !muted.includes(name))

  const changes = samples.flatMap((c, i) => i && c === samples[i - 1] ? [] : [{
    time: at(i / PER_SECOND),
    level: c?.gain ?? 0,
    silent: !c,
    layers: c && heard.map(([, patch]) => ({ cutoff: patch.cutoff(c), gain: patch.gain?.(c) ?? 1, pan: patch.pan?.(c) ?? 0 })),
  }])

  const notes = heard.map(() => [])
  const index = new Map(heard.map(([name], i) => [name, i]))
  const beat = beatSeconds(kind)
  for (let i = 0; PICKUP + i * beat < duration; i++) {
    const position = PICKUP + i * beat
    for (const event of eventsAtBeat(kind, controls(position), i)) {
      if (!index.has(event.voice)) continue
      const note = { time: at(position), hold: at(event.seconds), velocity: event.velocity }
      const layer = notes[index.get(event.voice)]
      if (event.grainSeed !== undefined) layer.push({ ...note, seed: event.grainSeed })
      else for (const midi of event.notes) layer.push({ ...note, hz: midiToHz(midi) })
    }
  }

  return {
    seconds: at(duration),
    changes,
    layers: heard.map(([, { limit, synth, highpass, movement }], i) => ({ limit, synth, highpass, movement, notes: notes[i] })),
    sweep: scanAt ? { perSecond: PER_SECOND * speed, progress: Array.from({ length: count }, (_, i) => scanAt(i / PER_SECOND)) } : null,
    mix: { ...mixes[kind], gain: mixes[kind].gain * OUTPUT_TRIM },
  }
}

// Keeps the most recently used pieces. Equal requests share one preparation; a failed one can be tried again.
export class PieceCache {
  constructor(size) {
    this.size = size
    this.pieces = new Map()
  }

  get(key, make) {
    const piece = this.pieces.get(key) ?? make()
    this.pieces.delete(key)
    this.pieces.set(key, piece)
    piece.catch(() => { if (this.pieces.get(key) === piece) this.pieces.delete(key) })
    if (this.pieces.size > this.size) this.pieces.delete(this.pieces.keys().next().value)
    return piece
  }
}
