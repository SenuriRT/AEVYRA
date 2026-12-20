import { featureDatasets } from '../sonification/adapters/mlFeatures.js'

// Short descriptions of what the sound is following. They describe the rendered pictures, never physical amounts.
const stories = {
  'night-lights': {
    share: (groups, values) => values.litShare, digits: 2, subject: 'lights', noun: 'year',
    sound: 'More light brings higher notes and more sparkles.',
  },
  aerosols: {
    share: (groups, values) => values.aerosolShare, digits: 1, subject: 'aerosol colors', noun: 'observation',
    sound: 'Each aerosol color has its own voice, louder when it covers more.',
  },
  co2: {
    share: (groups, values) => values.groupShares[groups.indexOf('hot')], digits: 1, subject: 'hot colors', noun: 'observation',
    sound: 'More hot color makes the sound brighter and fuller.',
  },
}
const SAME = 0.02 // relative changes under 2% are called "about the same"

export function narrate(kind, step, regionId = 'global') {
  const story = stories[kind]
  if (!story) return null
  const dataset = featureDatasets[kind]
  const readings = dataset.frames.map((frame, index) => {
    const view = dataset.get(frame[dataset.step], regionId)
    return { index, step: frame[dataset.step], share: view ? story.share(dataset.groups, view.values) : null }
  })
  const current = readings.find(reading => reading.step === step)
  if (!current) return null
  const title = kind === 'night-lights' ? String(step) : 'Observation ' + (current.index + 1)
  if (!Number.isFinite(current.share)) return { caption: 'No reading for this region in this frame, so it is silent.', spoken: title + '. No reading.' }

  const known = readings.filter(reading => Number.isFinite(reading.share)).map(reading => reading.share)
  const before = readings[current.index - 1]?.share
  const subject = story.subject[0].toUpperCase() + story.subject.slice(1)
  const top = Math.max(...known)
  const bottom = Math.min(...known)
  const varied = known.length > 2 && top > bottom
  let trend = ''
  if (varied && current.share === top) trend = `the most of any ${story.noun}`
  else if (varied && current.share === bottom) trend = `the least of any ${story.noun}`
  else if (Number.isFinite(before)) {
    const difference = current.share - before
    trend = Math.abs(difference) <= SAME * before ? `about the same as the ${story.noun} before`
      : `${difference > 0 ? 'more' : 'less'} than the ${story.noun} before`
  }
  const amount = (100 * current.share).toFixed(story.digits) + '%'
  return {
    caption: `${subject} cover ${amount} of the picture${trend && ', ' + trend}. ${story.sound}`,
    spoken: `${title}. ${trend ? subject + ': ' + trend : subject + ' cover ' + amount.replace('%', ' percent')}.`,
  }
}
