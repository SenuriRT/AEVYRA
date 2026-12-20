export const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

// Browsers start with their oldest, most robotic voice, so look for a lifelike one. Best first.
const LIFELIKE = [
  /\b(natural|neural)\b/i, // Microsoft Edge
  /\b(premium|enhanced|siri)\b/i, // Apple, when downloaded
  /^google us english/i, // Chrome on computers; needs an internet connection
  /^google uk english female/i,
  /\b(samantha|ava|allison|zoe)\b/i, // Apple
]

export function rankVoices(voices) {
  const score = ({ name, lang, default: usual }) => {
    const style = LIFELIKE.findIndex(pattern => pattern.test(name))
    return (style < 0 ? 0 : 10 * (LIFELIKE.length - style)) + (/^en[-_]US/i.test(lang) ? 2 : 0) + (usual ? 1 : 0)
  }
  return voices.filter(voice => /^en\b|^en[-_]/i.test(voice.lang)).sort((a, b) => score(b) - score(a))
}

// The list of voices often arrives a moment after the page does.
let listed
function listVoices() {
  listed ??= new Promise(resolve => {
    const synth = window.speechSynthesis
    if (synth.getVoices().length) return resolve()
    synth.addEventListener('voiceschanged', resolve, { once: true })
    setTimeout(resolve, 1000)
  })
  return listed.then(() => rankVoices(window.speechSynthesis.getVoices()))
}
if (speechSupported) void listVoices()

// Online voices stop after about 15 seconds, so long texts are spoken one sentence at a time.
export const sentencesOf = text => text.match(/.+?[.!?](?=\s|$)|.+$/g)?.map(sentence => sentence.trim()) ?? []

let turn = 0
export function stopSpeaking() {
  turn++
  if (speechSupported) window.speechSynthesis.cancel()
}

// Resolves to false if the voice failed. Some browsers forget to report the end, so a generous time limit
// based on the length of the text keeps the tour from getting stuck.
function speakSentence(sentence, voice, rate) {
  return new Promise(resolve => {
    const limit = setTimeout(() => finish(true), 5000 + 150 * sentence.length)
    function finish(spoken) {
      clearTimeout(limit)
      resolve(spoken)
    }
    const utterance = new SpeechSynthesisUtterance(sentence)
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? 'en-US'
    utterance.rate = rate
    utterance.onend = () => finish(true)
    utterance.onerror = () => finish(false)
    window.speechSynthesis.speak(utterance)
  })
}

// Resolves when the text has been spoken, or when something else interrupts it.
export async function speak(text, { rate = 1 } = {}) {
  stopSpeaking()
  const mine = turn
  const voices = await listVoices()
  let voice = voices[0]
  for (const sentence of sentencesOf(text)) {
    if (turn !== mine) return
    if (await speakSentence(sentence, voice, rate) || turn !== mine) continue
    // An online voice fails without a connection; the device's own voice still works.
    voice = voices.find(other => other.localService && other !== voice)
    await speakSentence(sentence, voice, rate)
  }
}

// Leaves a screen reader time to read a live-region message before the sound starts.
export const readingTime = text => 900 + 65 * text.length
