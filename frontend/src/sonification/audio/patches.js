// Every instrument setting, shared by the live engine (Tone.js) and the prepared renderer (render.js).
export const BASS_CUT = { frequency: 75, Q: 0.5 }
// Phone and laptop speakers distort when driven hard, so every story plays about 3 dB quieter than its mix balance.
export const OUTPUT_TRIM = 0.7
export const CONTROL_RAMP = 0.29 // seconds for level, filter and stereo changes between observations
export const RETRACE = 0.30 // seconds the sweep takes to glide back to the left at a frame change
export const PICKUP = 0.082 // seconds before the first beat
export const LAYER_Q = 0.55
export const HIGHPASS_Q = 0.60
export const mixes = {
  'night-lights': { gain: 3.0, reverb: 0.16, decay: 1.85 },
  aerosols: { gain: 2.55, reverb: 0.25, decay: 1.90 },
  co2: { gain: 1.45, reverb: 0.25, decay: 2.55 },
}

const adsr = ([attack, decay, sustain, release]) => ({ attack, decay, sustain, release })
const synth = (type, envelope) => ({ type, envelope: adsr(envelope) })
const fm = (type, ratio, index, envelope, modulationEnvelope) => ({
  type, envelope: adsr(envelope), fm: { ratio, index, envelope: adsr(modulationEnvelope) },
})
// The rhythmic pulse swells in softly. A faster start sounds like a knock or a crack on small speakers.
const SOFT_PULSE = [0.035, 0.17, 0, 0.20]
// A slow stereo shimmer on the air and dust layers. Delay in milliseconds.
export const CHORUS = { frequency: 0.21, delayTime: 6.8, depth: 0.30, wet: 0.38 }

export const patches = {
  'night-lights': {
    strings: { limit: 9, synth: synth('triangle4', [0.82, 0.75, 0.72, 1.65]), cutoff: c => c.filterHz * 0.78, gain: c => c.padGain, pan: c => c.pan },
    cello: { limit: 4, synth: fm('triangle', 1, 0.52, [0.50, 0.55, 0.76, 1.15], [0.42, 0.70, 0.40, 0.94]), cutoff: () => 720, gain: c => c.celloGain, pan: c => c.pan * 0.5 },
    piano: { limit: 5, synth: fm('sine', 2, 1.48, [0.019, 0.44, 0.20, 0.72], [0.012, 0.19, 0.032, 0.24]), cutoff: c => c.filterHz, pan: c => c.pan },
    sparkle: { limit: 4, synth: fm('sine', 2.5, 0.62, [0.012, 0.23, 0.08, 0.55], [0.012, 0.15, 0.06, 0.31]), cutoff: () => 4800, pan: c => c.sparklePan },
    rumble: { limit: 2, synth: synth('sine2', [1.15, 0.60, 0.62, 1.30]), cutoff: () => 95, highpass: 27 },
    pulse: { limit: 2, synth: synth('sine2', SOFT_PULSE), cutoff: () => 1100, pan: () => 0 },
  },
  aerosols: {
    flute: { limit: 4, synth: fm('sine', 2, 0.52, [0.59, 0.48, 0.77, 1.10], [0.43, 0.62, 0.39, 0.96]), cutoff: c => c.filterHz, pan: c => c.pans.flute },
    sulfate: { limit: 6, synth: synth('sine3', [1.12, 0.80, 0.72, 1.64]), cutoff: c => c.filterHz * 0.70, gain: c => c.sulfateGain, pan: c => c.pans.sulfate, movement: true },
    smoke: { limit: 6, synth: fm('sine2', 1.41, 0.68, [1.26, 0.87, 0.65, 1.50], [0.96, 0.70, 0.32, 1.12]), cutoff: () => 440, gain: c => c.smokeGain, pan: c => c.pans.smoke },
    dust: { limit: 3, grains: true, highpass: 140, cutoff: c => c.dustHz, pan: c => c.pans.dust, movement: true },
    salt: { limit: 3, synth: synth('sine2', [0.14, 0.22, 0.12, 0.55]), cutoff: () => 1500, pan: c => c.pans.salt },
    pulse: { limit: 2, synth: synth('sine2', SOFT_PULSE), cutoff: () => 900, pan: () => 0 },
  },
  co2: {
    cello: { limit: 4, synth: fm('triangle3', 1, 0.38, [0.67, 0.90, 0.72, 1.75], [0.48, 0.90, 0.26, 1.35]), cutoff: c => c.filterHz, pan: c => c.pan * 0.7 },
    strings: { limit: 9, synth: synth('triangle4', [1.52, 0.73, 0.72, 2.44]), cutoff: c => c.stringsHz, gain: c => c.padGain, pan: c => c.pan },
    piano: { limit: 4, synth: fm('sine', 2, 0.83, [0.029, 0.65, 0.18, 1.18], [0.020, 0.32, 0.10, 0.67]), cutoff: c => c.filterHz, pan: c => c.pianoPan },
    drone: { limit: 3, synth: synth('sine2', [1.35, 0.58, 0.69, 2.08]), cutoff: () => 305, highpass: 38 },
    pulse: { limit: 2, synth: synth('sine2', SOFT_PULSE), cutoff: () => 800, pan: () => 0 },
    glint: { limit: 3, synth: synth('sine', [0.010, 0.25, 0, 0.60]), cutoff: () => 4200, pan: c => c.pianoPan },
  },
}

// The room: seeded, low-passed noise with a short predelay and a cubic falloff. Two channels.
export function roomImpulse(seconds, rate) {
  const start = Math.round(0.029 * rate)
  const tail = Math.round(seconds * rate)
  const smoothing = 0.69 ** (48000 / rate) // keeps the room equally bright at every sample rate
  return [0, 1].map(channel => {
    const data = new Float32Array(start + tail)
    let seed = 8171 + 6271 * channel
    let previous = 0
    for (let i = 0; i < tail; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      previous = (1 - smoothing) * (seed / 2147483648 - 1) + smoothing * previous
      data[start + i] = previous * (1 - i / tail) ** 3 * (10 / Math.sqrt(tail))
    }
    return data
  })
}

// Browsers scale a room recording to a standard loudness before using it (the Web Audio convolver formula).
// Worked out at 48 kHz, the usual device rate, so the room is equally loud at every rate.
export function roomScale(seconds) {
  const channels = roomImpulse(seconds, 48000)
  const power = channels.reduce((sum, data) => sum + data.reduce((total, x) => total + x * x, 0), 0)
  return 0.00125 * (44100 / 48000) / Math.sqrt(power / (2 * channels[0].length))
}
