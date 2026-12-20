import { sweepPan } from '../playback/sweep.js'
import { BREATH_GAIN, BREATH_Q, dustNoise, GRAIN_FADE_OUT, GRAIN_RELEASE, grainShape } from './dust.js'
import { BASS_CUT, CHORUS, CONTROL_RAMP, HIGHPASS_Q, LAYER_Q, RETRACE, roomImpulse, roomScale } from './patches.js'

// Calculates a whole piece as samples. It follows the same recipe as the live engine (the Web Audio and Tone.js
// formulas for oscillators, envelopes, filters, panning and the room), but costs a fraction of the work and gives
// the same samples on every device. The safety limiter is applied on playback.

export const LEAD_IN = 0.062 // seconds before the score starts; matches the live engine's start delay
const FADE = 0.042
const TAIL = 0.06
const BLOCK = 32 // samples between control updates
const SYNTH_LEVEL = 10 ** (-10 / 20) // Tone.js plays both halves of an FM voice at -10 dB
const FIRST_CUTOFF = 1200
const TABLE = 8192

const tables = new Map()
function waveTable(type) {
  if (tables.has(type)) return tables.get(type)
  const [, shape, digits] = /^(sine|triangle)(\d*)$/.exec(type) ?? []
  if (!shape) throw new Error('Unsupported waveform: ' + type)
  const partials = Number(digits) || (shape === 'sine' ? 1 : 63)
  const table = new Float32Array(TABLE + 1)
  let peak = 0
  for (let i = 0; i < TABLE; i++) {
    const phase = 2 * Math.PI * i / TABLE
    let value = 0
    for (let n = 1; n <= partials; n++) {
      if (shape === 'sine') value += Math.sin(n * phase)
      else if (n & 1) value += ((n - 1 >> 1) & 1 ? -1 : 1) * Math.sin(n * phase) / (n * n)
    }
    table[i] = value
    peak = Math.max(peak, Math.abs(value))
  }
  for (let i = 0; i < TABLE; i++) table[i] /= peak
  table[TABLE] = table[0]
  tables.set(type, table)
  return table
}

// Linear attack, then exponential approaches that finish with a short straight line, as in Tone.js.
function writeEnvelope(out, length, { attack, decay, sustain, release }, hold, velocity, rate) {
  const approach = (from, to, time, span) => {
    const tau = Math.log(span + 1) / Math.log(200)
    if (time >= span) return to
    if (time <= 0.9 * span) return to + (from - to) * Math.exp(-time / tau)
    const bend = to + (from - to) * Math.exp(-0.9 * span / tau)
    return bend + (to - bend) * (time - 0.9 * span) / (0.1 * span)
  }
  const held = time => time < attack ? velocity * time / attack : approach(velocity, velocity * sustain, time - attack, decay)
  const last = held(hold)
  for (let i = 0; i < length; i++) {
    const time = i / rate
    out[i] = time < hold ? held(time) : approach(last, 0, time - hold, release)
  }
}

function addNote(out, { type, envelope, fm }, { time, hold, hz, velocity }, rate, scratch) {
  const first = Math.ceil(time * rate)
  const length = Math.min(out.length - first, Math.ceil((hold + envelope.release) * rate))
  if (length <= 0) return
  const wave = waveTable(type)
  const [level, bend] = scratch
  writeEnvelope(level, length, envelope, hold, velocity, rate)
  const step = hz / rate * TABLE
  let phase = (first / rate - time) * hz * TABLE
  if (!fm) {
    for (let i = 0; i < length; i++) {
      const at = phase | 0
      out[first + i] += level[i] * (wave[at] + (wave[at + 1] - wave[at]) * (phase - at))
      phase += step
      if (phase >= TABLE) phase -= TABLE
    }
    return
  }
  const sine = waveTable('sine')
  writeEnvelope(bend, length, fm.envelope, hold, velocity, rate)
  const modStep = step * fm.ratio
  const depth = step * fm.index * SYNTH_LEVEL
  let modPhase = phase * fm.ratio
  for (let i = 0; i < length; i++) {
    const at = phase | 0
    out[first + i] += SYNTH_LEVEL * level[i] * (wave[at] + (wave[at + 1] - wave[at]) * (phase - at))
    const m = modPhase | 0
    phase += step + depth * bend[i] * (sine[m] + (sine[m + 1] - sine[m]) * (modPhase - m))
    if (phase >= TABLE) phase -= TABLE
    else if (phase < 0) phase += TABLE
    modPhase += modStep
    if (modPhase >= TABLE) modPhase -= TABLE
  }
}

// One breath of wind: noise that swells and fades, heard through two narrow band-pass filters.
function addGrain(out, noise, { time, hold, seed, velocity }, rate) {
  const { length, fadeIn, hz, offset } = grainShape(seed, hold)
  const first = Math.round(time * rate)
  const from = Math.round(offset * rate)
  const sounding = Math.ceil((length + GRAIN_FADE_OUT) * rate)
  const end = Math.min(out.length - first, sounding + Math.ceil(0.1 * rate)) // the filters ring on briefly
  for (const frequency of hz) {
    const w = 2 * Math.PI * frequency / rate
    const alpha = Math.sin(w) / (2 * BREATH_Q)
    const b0 = alpha / (1 + alpha)
    const a1 = -2 * Math.cos(w) / (1 + alpha)
    const a2 = (1 - alpha) / (1 + alpha)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < end; i++) {
      const t = i / rate
      const level = i < sounding ? Math.min(1, t / fadeIn, 1 - (t - length) / GRAIN_FADE_OUT) : 0
      const x = level * BREATH_GAIN * velocity * (noise[from + i] ?? 0)
      const y = b0 * (x - x2) - a1 * y1 - a2 * y2
      x2 = x1
      x1 = x
      y2 = y1
      y1 = y
      out[first + i] += y
    }
  }
}

// The slow shimmer: a copy whose delay drifts in opposite directions left and right.
function addChorus(input, output, rate) {
  const dry = Math.cos(CHORUS.wet * Math.PI / 2)
  const wet = Math.sin(CHORUS.wet * Math.PI / 2)
  const delay = CHORUS.delayTime / 1000 * rate
  input.forEach((from, channel) => {
    const to = output[channel]
    const swing = (channel ? -1 : 1) * CHORUS.depth
    for (let i = 0; i < from.length; i++) {
      const at = i - delay * (1 + swing * Math.sin(2 * Math.PI * CHORUS.frequency * i / rate))
      const k = Math.floor(at)
      const late = k < 0 ? 0 : from[k] + (from[k + 1] - from[k]) * (at - k)
      to[i] += dry * from[i] + wet * late
    }
  })
}

// Web Audio's low-pass and high-pass filter. `cutoffAt(sample)` is read once per block.
function filter(data, type, cutoffAt, Q, rate) {
  const resonance = 2 * 10 ** (Q / 20)
  let b0, b1, a1, a2, current
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let start = 0; start < data.length; start += BLOCK) {
    const cutoff = cutoffAt(start)
    if (cutoff !== current) {
      current = cutoff
      const w = 2 * Math.PI * Math.min(cutoff, rate / 2) / rate
      const alpha = Math.sin(w) / resonance
      const cos = Math.cos(w)
      const scale = 1 / (1 + alpha)
      b1 = (type === 'lowpass' ? 1 - cos : -1 - cos) * scale
      b0 = Math.abs(b1) / 2
      a1 = -2 * cos * scale
      a2 = (1 - alpha) * scale
    }
    const end = Math.min(data.length, start + BLOCK)
    for (let i = start; i < end; i++) {
      const x = data[i]
      const y = b0 * (x + x2) + b1 * x1 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = x
      y2 = y1
      y1 = Math.abs(y) < 1e-20 ? 0 : y
      data[i] = y
    }
  }
}

// A value that glides to each new target, as a function of time in seconds.
function glide(initial, targets, curve = 'linear') {
  let from = initial
  const parts = targets.map(({ time, value }, i) => {
    const part = { time, from, to: value }
    const next = targets[i + 1]
    const u = next ? Math.min(1, (next.time - time) / CONTROL_RAMP) : 1
    from = mix(part, u)
    return part
  })
  function mix({ from, to }, u) {
    if (u >= 1) return to
    return curve === 'exponential' ? from * (to / from) ** u : from + (to - from) * u
  }
  let index = 0
  return time => {
    while (index + 1 < parts.length && parts[index + 1].time <= time) index++
    const part = parts[index]
    return part && time >= part.time ? mix(part, (time - part.time) / CONTROL_RAMP) : initial
  }
}

function sweepAt({ perSecond, progress }) {
  let wrap = null
  return time => {
    const x = Math.max(0, time) * perSecond
    const i = Math.min(progress.length - 1, Math.floor(x))
    const step = progress.length > 1 ? progress[1] - progress[0] : 0
    if (i > 0 && progress[i] < progress[i - 1] - 0.5 && wrap?.i !== i) wrap = { i, pan: sweepPan(1) }
    const pan = sweepPan(progress[i] + (x - i) * step)
    const u = wrap ? (x - wrap.i) / perSecond / RETRACE : 1
    return u < 1 ? wrap.pan + (pan - wrap.pan) * u * u * (3 - 2 * u) : pan
  }
}

function fft(re, im, cos, sin) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2
    const stride = n / size
    for (let start = 0; start < n; start += size) {
      for (let k = 0, t = 0; k < half; k++, t += stride) {
        const a = start + k
        const b = a + half
        const r = re[b] * cos[t] + im[b] * sin[t]
        const m = im[b] * cos[t] - re[b] * sin[t]
        re[b] = re[a] - r
        im[b] = im[a] - m
        re[a] += r
        im[a] += m
      }
    }
  }
}

// Adds the room sound of `input` to `output`. Overlap-add convolution, both channels.
function addRoom(input, output, impulse, gain) {
  let size = 2
  while (size < 2 * impulse[0].length) size *= 2
  const step = size - impulse[0].length + 1
  const cos = new Float64Array(size / 2).map((_, i) => Math.cos(2 * Math.PI * i / size))
  const sin = new Float64Array(size / 2).map((_, i) => Math.sin(2 * Math.PI * i / size))
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  for (let channel = 0; channel < 2; channel++) {
    const roomRe = new Float64Array(size)
    const roomIm = new Float64Array(size)
    roomRe.set(impulse[channel])
    fft(roomRe, roomIm, cos, sin)
    const from = input[channel]
    const to = output[channel]
    // The impulse is real, so two blocks fit in one transform: one in the real part, one in the imaginary part.
    for (let start = 0; start < from.length; start += 2 * step) {
      re.fill(0)
      im.fill(0)
      re.set(from.subarray(start, start + step))
      im.set(from.subarray(Math.min(from.length, start + step), start + 2 * step))
      fft(re, im, cos, sin)
      for (let i = 0; i < size; i++) {
        const r = re[i] * roomRe[i] - im[i] * roomIm[i]
        // Swapping the parts turns the forward transform into the inverse one.
        re[i] = re[i] * roomIm[i] + im[i] * roomRe[i]
        im[i] = r
      }
      fft(re, im, cos, sin)
      const scale = gain / size
      for (let i = 0, end = Math.min(size, to.length - start); i < end; i++) to[start + i] += im[i] * scale
      for (let i = 0, end = Math.min(size, to.length - start - step); i < end; i++) to[start + step + i] += re[i] * scale
    }
  }
}

// 1 while there is data, 0 during observations without any, with a quick fade so old room sound cannot linger.
function gateAt(changes) {
  let index = 0
  let value = changes[0].silent ? 0 : 1
  let last = 0
  return time => {
    while (index + 1 < changes.length && changes[index + 1].time <= time) index++
    const step = (time - last) / FADE
    last = time
    value = changes[index].silent ? Math.max(0, value - step) : Math.min(1, value + step)
    return value
  }
}

export function renderPlan({ seconds, changes, layers, sweep, mix }, rate) {
  const length = Math.ceil((LEAD_IN + seconds + TAIL) * rate)
  const stereo = () => [new Float32Array(length), new Float32Array(length)]
  const scene = stereo()
  const shimmer = layers.some(layer => layer.movement) ? stereo() : null
  const noise = layers.some(layer => !layer.synth) ? dustNoise(rate) : null
  const out = stereo()
  const mono = new Float32Array(length)
  const scratch = [new Float32Array(length), new Float32Array(length)]
  // The first controls are in place before the score starts.
  const targets = pick => changes.map((change, i) => ({ time: i ? LEAD_IN + change.time : 0, value: pick(change) })).filter(({ value }) => value !== undefined)
  const level = glide(0, targets(change => change.level))

  layers.forEach((layer, index) => {
    if (!layer.notes.length) return
    mono.fill(0)
    const { synth } = layer
    const bus = layer.movement ? shimmer : scene
    const release = synth ? Math.max(synth.envelope.release, synth.fm?.envelope.release ?? 0) : GRAIN_RELEASE
    const free = Array(layer.limit).fill(-1) // a note is skipped when all voices of its layer are busy
    for (const note of layer.notes) {
      const slot = free.findIndex(time => time <= note.time)
      if (slot < 0) continue
      free[slot] = note.time + note.hold + release
      const heard = { ...note, time: LEAD_IN + note.time }
      if (synth) addNote(mono, synth, heard, rate, scratch)
      else addGrain(mono, noise, heard, rate)
    }
    const control = (name, initial, curve) => {
      const value = glide(initial, targets(change => change.layers?.[index][name]), curve)
      return sample => value(sample / rate)
    }
    if (layer.highpass) filter(mono, 'highpass', () => layer.highpass, HIGHPASS_Q, rate)
    filter(mono, 'lowpass', control('cutoff', FIRST_CUTOFF, 'exponential'), LAYER_Q, rate)
    const gain = control('gain', 1)
    const pan = control('pan', 0)
    let left
    let right
    for (let start = 0; start < length; start += BLOCK) {
      const angle = (pan(start + BLOCK) + 1) * Math.PI / 4
      const nextLeft = gain(start + BLOCK) * Math.cos(angle)
      const nextRight = gain(start + BLOCK) * Math.sin(angle)
      left ??= nextLeft
      right ??= nextRight
      for (let i = start, end = Math.min(length, start + BLOCK); i < end; i++) {
        const u = (i - start) / BLOCK
        bus[0][i] += (left + (nextLeft - left) * u) * mono[i]
        bus[1][i] += (right + (nextRight - right) * u) * mono[i]
      }
      left = nextLeft
      right = nextRight
    }
  })
  if (shimmer) addChorus(shimmer, scene, rate)

  // The dry mix moves with the scanner line; the room stays centred.
  const moving = sweep && sweepAt(sweep)
  let before = 0
  let left = Math.SQRT1_2
  let right = Math.SQRT1_2
  for (let start = 0; start < length; start += BLOCK) {
    const end = Math.min(length, start + BLOCK)
    const after = level(end / rate)
    const angle = ((moving ? moving(end / rate - LEAD_IN) : 0) + 1) * Math.PI / 4
    const nextLeft = Math.cos(angle)
    const nextRight = Math.sin(angle)
    for (let i = start; i < end; i++) {
      const u = (i - start) / BLOCK
      const gain = before + (after - before) * u
      scene[0][i] *= gain
      scene[1][i] *= gain
      const dry = 0.5 * (scene[0][i] + scene[1][i])
      out[0][i] = dry * (left + (nextLeft - left) * u)
      out[1][i] = dry * (right + (nextRight - right) * u)
    }
    before = after
    left = nextLeft
    right = nextRight
  }
  addRoom(scene, out, roomImpulse(mix.decay, rate), mix.reverb * roomScale(mix.decay))

  const opens = LEAD_IN * rate
  const closes = (LEAD_IN + seconds) * rate
  const fade = FADE * rate
  for (const channel of out) {
    const gate = gateAt(changes)
    for (let i = 0; i < length; i++) {
      channel[i] *= mix.gain * gate(i / rate - LEAD_IN) * Math.min(1, Math.max(0, Math.min((i - opens) / fade, 1 - (i - closes) / fade)))
    }
    filter(channel, 'highpass', () => BASS_CUT.frequency, BASS_CUT.Q, rate)
  }
  return out
}
