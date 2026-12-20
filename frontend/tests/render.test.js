import assert from 'node:assert/strict'
import test from 'node:test'
import { LEAD_IN, renderPlan } from '../src/sonification/audio/render.js'
import { featureDatasets, getFeatureFrame } from '../src/sonification/adapters/mlFeatures.js'
import { mapReferenceFrame } from '../src/sonification/mappings/referenceProfiles.js'
import { createFrameSchedule } from '../src/sonification/playback/schedule.js'
import { PieceCache, writePlan } from '../src/sonification/playback/score.js'

const RATE = 48000
const kind = 'night-lights'
const steps = featureDatasets[kind].frames.map(frame => frame[featureDatasets[kind].step])
const controls = step => mapReferenceFrame(kind, getFeatureFrame(kind, step, 'global'))
const clip = (step, options = {}) => {
  const c = controls(step)
  return renderPlan(writePlan({ kind, duration: 4.5, speed: 1, controlsAt: () => c, muted: [], ...options }), RATE)
}
const rms = (data, from = 0, to = data.length) => {
  let sum = 0
  for (let i = from; i < to; i++) sum += data[i] ** 2
  return Math.sqrt(sum / (to - from))
}
const energy = ([left, right]) => Math.hypot(rms(left), rms(right))

for (const kind of Object.keys(featureDatasets)) test(kind + ': the whole piece is clean, sounds all the way through and does not clip', () => {
  const { frames, step: id } = featureDatasets[kind]
  const steps = frames.map(frame => frame[id])
  const schedule = createFrameSchedule(steps)
  const map = new Map(steps.map(step => [step, mapReferenceFrame(kind, getFeatureFrame(kind, step, 'global'))]))
  const plan = writePlan({
    kind, duration: schedule.duration, speed: 0.75, muted: [],
    controlsAt: at => map.get(schedule.at(at).step), scanAt: at => schedule.at(at).progress,
  })
  const channels = renderPlan(plan, RATE)
  for (const data of channels) {
    assert.ok(data.every(Number.isFinite))
    assert.ok(data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0) < 0.7)
    assert.ok(data.length >= (LEAD_IN + 36) * RATE)
    let jump = 0
    for (let i = 1; i < data.length; i++) jump = Math.max(jump, Math.abs(data[i] - data[i - 1]))
    assert.ok(jump < 0.1, 'no clicks')
  }
  for (let second = 1; second < 35; second++) {
    assert.ok(energy(channels.map(data => data.subarray(second * RATE, (second + 1) * RATE))) > 0.003, 'sound in second ' + second)
  }
})

test('the same data gives exactly the same samples, and more light is louder', () => {
  assert.deepEqual(clip(2012), clip(2012))
  assert.ok(energy(clip(2023)) > 1.2 * energy(clip(2012)))
})

test('switching off a layer removes it, and all layers off is silent', () => {
  const all = ['strings', 'cello', 'piano', 'sparkle', 'rumble', 'pulse']
  assert.ok(energy(clip(2023, { muted: ['piano'] })) < energy(clip(2023)))
  assert.equal(energy(clip(2023, { muted: all })), 0)
})

test('the sound moves from left to right with the scanner', () => {
  const [left, right] = clip(2023, { scanAt: at => at / 4.5 })
  assert.ok(rms(left, 0, RATE) > 1.5 * rms(right, 0, RATE))
  assert.ok(rms(right, 3.5 * RATE, 4.5 * RATE) > 1.5 * rms(left, 3.5 * RATE, 4.5 * RATE))
})

test('an observation without data is silent', () => {
  const c = controls(2023)
  const channels = clip(2023, { controlsAt: at => at < 2.25 ? c : null })
  assert.ok(energy(channels.map(data => data.subarray(RATE, 2 * RATE))) > 0.01)
  assert.ok(energy(channels.map(data => data.subarray(3 * RATE, 4 * RATE))) < 1e-5)
})

test('the spoken guide gets a pause after every observation, and none after the end', () => {
  const schedule = createFrameSchedule(steps)
  const ends = []
  for (let at = 0; (at = schedule.endOf(at)) !== null;) ends.push(at)
  assert.equal(ends.length, steps.length)
  assert.equal(ends.at(-1), schedule.duration)
  ends.forEach((end, i) => assert.equal(schedule.at(end - 0.001).step, steps[i]))
})

test('the cache shares work, forgets the oldest piece and retries failures', async () => {
  const cache = new PieceCache(2)
  let made = 0
  const make = async () => ++made
  assert.equal(await cache.get('a', make), 1)
  assert.equal(await cache.get('a', make), 1)
  await cache.get('b', make)
  await cache.get('c', make)
  assert.equal(await cache.get('a', make), 4)
  await assert.rejects(cache.get('x', async () => { throw new Error('no') }))
  assert.equal(await cache.get('x', async () => 'ok'), 'ok')
})
