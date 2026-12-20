import * as Tone from 'tone'

// Tone.js defaults to the smallest audio buffer ('interactive'), which is the first thing to stutter on
// laptop speakers, weaker laptops and Bluetooth earphones. Even the 'playback' hint gives only about 20 ms in
// Chrome on Windows, and busy laptops still dropped audio. Sonification is scheduled ahead of time and never needs
// instant response, so ask for a quarter of a second. GeneratedAudioEngine.audible() keeps the visuals in step.
// Must run before any Tone node is created.
const BUFFER_SECONDS = 0.25
let configured = false

export function configureAudioContext() {
  if (configured) return
  configured = true
  try {
    Tone.setContext(new Tone.Context({ latencyHint: BUFFER_SECONDS }), true)
  } catch {
    // Keep Tone's default context; the sound still plays, only with the small buffer.
  }
}

// Must be called directly from a tap or key press; browsers keep audio locked until then.
export function unlockPlayback() {
  configureAudioContext()
  return Tone.start()
}
