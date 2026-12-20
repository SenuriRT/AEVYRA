import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { pictureOf, soundLesson, takeaway } from '../src/data/lessons.js'
import { shareOf } from '../src/data/narration.js'
import { featureDatasets } from '../src/sonification/adapters/mlFeatures.js'
import { eventsAtBeat, mapReferenceFrame } from '../src/sonification/mappings/referenceProfiles.js'

const controlsFor = (kind, step) => mapReferenceFrame(kind, featureDatasets[kind].get(step, 'global'))
const playsVoice = (kind, controls, voice) => Array.from({ length: 12 }, (_, beat) => eventsAtBeat(kind, controls, beat))
  .flat().filter(event => event.voice === voice).length

test('each lesson plays the real lowest and highest observation, and they sound different', () => {
  for (const [kind, { frames, step }] of Object.entries(featureDatasets)) {
    const [low, high] = soundLesson(kind).examples
    const shares = frames.map(frame => shareOf(kind, frame[step]))
    assert.equal(shareOf(kind, low.step), Math.min(...shares))
    assert.equal(shareOf(kind, high.step), Math.max(...shares))
    const louder = 20 * Math.log10(controlsFor(kind, high.step).gain / controlsFor(kind, low.step).gain)
    assert.ok(louder > 2, kind + ' is clearly louder in the high example')
  }
})

test('the spoken cues are true of the notes that play', () => {
  const [dark, bright] = soundLesson('night-lights').examples.map(example => controlsFor('night-lights', example.step))
  assert.ok(playsVoice('night-lights', bright, 'sparkle') > playsVoice('night-lights', dark, 'sparkle'))
  assert.ok(bright.lift > dark.lift)
  const [cool, hot] = soundLesson('co2').examples.map(example => controlsFor('co2', example.step))
  assert.equal(playsVoice('co2', cool, 'glint'), 0)
  assert.ok(playsVoice('co2', hot, 'glint') > 0)
  const [thin, full] = soundLesson('aerosols').examples.map(example => controlsFor('aerosols', example.step))
  assert.ok(full.sulfateGain > thin.sulfateGain && full.smokeGain > thin.smokeGain)
})

test('every story has a picture description and a takeaway', () => {
  for (const kind of Object.keys(featureDatasets)) {
    assert.ok(pictureOf(kind).length > 100)
    assert.doesNotMatch(takeaway(kind), /NaN|undefined/)
  }
  assert.match(takeaway('night-lights'), /2012 to 2023.*about 40 percent/)
})

test('Vercel serves every page address', () => {
  const { rewrites } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)))
  const stories = readFileSync(new URL('../src/data/earthStories.js', import.meta.url), 'utf8')
  const paths = [...stories.matchAll(/^ {2}path: '([^']+)'/gm)].map(match => match[1])
  assert.equal(paths.length, 3)
  for (const path of [...paths, '/listen']) {
    assert.ok(rewrites.some(rule => rule.source === path && rule.destination === '/index.html'), path)
  }
})
