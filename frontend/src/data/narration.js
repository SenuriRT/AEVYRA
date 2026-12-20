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
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth']

// What the voice says, worded the way a person would. Two versions take turns so the story does not sound like a list.
const phrases = {
  'night-lights': {
    open: step => `In ${step}`,
    most: 'the lights covered more of the picture than in any other year',
    least: 'the lights covered less of the picture than in any other year',
    more: ['the lights spread further than the year before', 'the lights covered more of the picture than the year before'],
    less: ['the lights covered less of the picture than the year before', 'the lights pulled back from the year before'],
    same: ['the lights looked much the same as the year before', 'the lights barely changed'],
    cover: amount => `the lights covered ${amount} of the picture`,
  },
  aerosols: cloudPhrases('the aerosol colors'),
  co2: cloudPhrases('the hot colors'),
}
function cloudPhrases(subject) {
  return {
    open: (step, index) => `In the ${ORDINALS[index]} picture`,
    most: `${subject} cover more than at any other time`,
    least: `${subject} cover less than at any other time`,
    more: [`${subject} have spread`, `${subject} cover more than before`],
    less: [`${subject} have shrunk back`, `${subject} cover less than before`],
    same: [`${subject} look much the same`, `${subject} have barely changed`],
    cover: amount => `${subject} cover ${amount} of the view`,
  }
}
const SAME = 0.02 // relative changes under 2% are called "about the same"

// The share of the picture that a story's sound follows, or null when there is no reading.
export function shareOf(kind, step, regionId = 'global') {
  const dataset = featureDatasets[kind]
  const view = dataset.get(step, regionId)
  return view ? stories[kind].share(dataset.groups, view.values) : null
}

export function narrate(kind, step, regionId = 'global') {
  const story = stories[kind]
  if (!story) return null
  const dataset = featureDatasets[kind]
  const readings = dataset.frames.map((frame, index) => {
    return { index, step: frame[dataset.step], share: shareOf(kind, frame[dataset.step], regionId) }
  })
  const current = readings.find(reading => reading.step === step)
  if (!current) return null
  const phrase = phrases[kind]
  const open = phrase.open(step, current.index)
  if (!Number.isFinite(current.share)) return { caption: 'No reading for this region in this frame, so it is silent.', spoken: open + ', there is no reading for this region.' }

  const known = readings.filter(reading => Number.isFinite(reading.share)).map(reading => reading.share)
  const before = readings[current.index - 1]?.share
  const subject = story.subject[0].toUpperCase() + story.subject.slice(1)
  const top = Math.max(...known)
  const bottom = Math.min(...known)
  const varied = known.length > 2 && top > bottom
  const amount = (100 * current.share).toFixed(story.digits) + '%'
  const pick = versions => versions[current.index % versions.length]
  let trend = ''
  let said = phrase.cover(amount.replace('%', ' percent'))
  if (varied && current.share === top) {
    trend = `the most of any ${story.noun}`
    said = phrase.most
  } else if (varied && current.share === bottom) {
    trend = `the least of any ${story.noun}`
    said = phrase.least
  }
  else if (Number.isFinite(before)) {
    const difference = current.share - before
    const same = Math.abs(difference) <= SAME * before
    trend = same ? `about the same as the ${story.noun} before` : `${difference > 0 ? 'more' : 'less'} than the ${story.noun} before`
    said = pick(same ? phrase.same : difference > 0 ? phrase.more : phrase.less)
  }
  return {
    caption: `${subject} cover ${amount} of the picture${trend && ', ' + trend}. ${story.sound}`,
    spoken: `${open}, ${said}.`,
  }
}
