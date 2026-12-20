import assert from 'node:assert/strict'
import test from 'node:test'
import { pictureOf } from '../src/data/lessons.js'
import { rankVoices, sentencesOf } from '../src/services/speech.js'

const voice = (name, lang = 'en-US', usual = false) => ({ name, lang, default: usual })
const best = (...voices) => rankVoices(voices)[0]?.name

test('the most lifelike English voice is chosen', () => {
  const david = voice('Microsoft David - English (United States)', 'en-US', true)
  assert.equal(best(david, voice('Google Deutsch', 'de-DE'), voice('Google US English')), 'Google US English')
  assert.equal(best(david, voice('Google US English'), voice('Microsoft Aria Online (Natural) - English (United States)')), 'Microsoft Aria Online (Natural) - English (United States)')
  assert.equal(best(voice('Microsoft Zira - English (United States)'), david), david.name)
  assert.equal(best(voice('Google Deutsch', 'de-DE')), undefined)
})

test('long texts are split into whole sentences, and decimals stay together', () => {
  assert.deepEqual(sentencesOf('Lights cover 0.85 percent. Listen closely.'), ['Lights cover 0.85 percent.', 'Listen closely.'])
  const picture = pictureOf('aerosols')
  assert.equal(sentencesOf(picture).join(' '), picture)
})
