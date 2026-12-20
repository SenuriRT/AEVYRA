import assert from 'node:assert/strict'
import test from 'node:test'
import { narrate } from '../src/data/narration.js'
import { featureDatasets } from '../src/sonification/adapters/mlFeatures.js'
import { eventsAtBeat, mapReferenceFrame } from '../src/sonification/mappings/referenceProfiles.js'

const controlsFor = (kind, step) => mapReferenceFrame(kind, featureDatasets[kind].get(step, 'global'))
const decibels = ratio => 20 * Math.log10(ratio)

test('more light is clearly louder and ends the phrase on a higher note', () => {
  const dark = controlsFor('night-lights', 2012)
  const bright = controlsFor('night-lights', 2023)
  assert.ok(decibels(bright.gain / dark.gain) > 2.5)
  const closing = controls => eventsAtBeat('night-lights', controls, 4).find(event => event.voice === 'piano').notes[0]
  assert.ok(closing(bright) - closing(dark) >= 7, 'at least a fifth higher')
  const lifts = featureDatasets['night-lights'].frames.map(frame => controlsFor('night-lights', frame.year).lift)
  assert.ok(new Set(lifts).size >= 3, 'the ladder has several steps across the years')
})

test('aerosol pads follow their own color share over an audible range', () => {
  const frames = featureDatasets.aerosols.frames.map(frame => controlsFor('aerosols', frame.frameIndex))
  for (const name of ['sulfateGain', 'smokeGain']) {
    const values = frames.map(frame => frame[name])
    assert.ok(decibels(Math.max(...values) / Math.min(...values)) > 7, name)
  }
})

test('CO₂ scene level follows the hot-color share', () => {
  const dataset = featureDatasets.co2
  const readings = dataset.frames.map(frame => controlsFor('co2', frame.frameNumber))
  const sorted = [...readings].sort((a, b) => a.activity - b.activity)
  assert.ok(decibels(sorted.at(-1).gain / sorted[0].gain) > 2)
})

test('narration matches the data for every observation and region', () => {
  for (const [kind, dataset] of Object.entries(featureDatasets)) {
    for (const region of ['global', ...dataset.regions.map(item => item.id)]) {
      for (const frame of dataset.frames) {
        const text = narrate(kind, frame[dataset.step], region)
        assert.ok(text.caption && text.spoken)
        assert.doesNotMatch(text.caption + text.spoken, /NaN|undefined|null|ppm/)
        if (!dataset.get(frame[dataset.step], region)) assert.match(text.caption, /No reading/)
      }
    }
  }
  assert.match(narrate('night-lights', 2023).spoken, /^In 2023, the lights covered more of the picture than in any other year\.$/)
  assert.match(narrate('night-lights', 2012).caption, /the least of any year/)
  assert.match(narrate('night-lights', 2020).caption, /less than the year before/)
  assert.equal(narrate('night-lights', 1999), null)
})
