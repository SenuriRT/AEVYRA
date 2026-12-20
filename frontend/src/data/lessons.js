import { featureDatasets } from '../sonification/adapters/mlFeatures.js'
import { shareOf } from './narration.js'

// Two examples per story: the observation with the least and the most of what the sound follows.
// Both play the same opening chord, so the only thing that changes is the data.
const texts = {
  'night-lights': {
    rule: 'Listen for how high each phrase ends. More light means higher, louder, and more sparkles.',
    low: ['Least light', 'Quieter. The phrase ends on a low note.'],
    high: ['Most light', 'Louder. The phrase ends on a high note, with more sparkles.'],
    picture: 'A flat map of the world at night, on black. The land is a faint gray brown. Lights are small golden dots. They crowd together over the eastern United States, Europe, India, eastern China, and Japan. The oceans, deserts, and far north are almost empty.',
  },
  aerosols: {
    rule: 'Listen for how full the sound is. More aerosol color in the picture means a louder, thicker sound.',
    low: ['Least aerosol color', 'Thinner and quieter.'],
    high: ['Most aerosol color', 'Louder, with fuller pads underneath.'],
    picture: 'A flat map of the world, on black, covered in colored swirls. Purple and pink dust streams from North Africa across the Atlantic Ocean. Orange and red smoke glows over central Africa and South America. Green sulfates drift across the north. Blue sea salt curls into spirals over the southern oceans.',
  },
  co2: {
    rule: 'Listen for brightness. More hot color in the picture means a louder, brighter sound with faint high glints.',
    low: ['Least hot color', 'Darker and quieter, with no high glints.'],
    high: ['Most hot color', 'Brighter and louder, with high glints.'],
    picture: 'A globe slowly turning against black space. Thin brown haze wraps around it. Where the model shows more carbon dioxide, the haze glows orange. In the first picture, the brightest orange is over East Asia.',
  },
}

export const pictureOf = kind => texts[kind].picture

export function soundLesson(kind) {
  const { frames, step } = featureDatasets[kind]
  const ranked = frames.map(frame => frame[step]).sort((a, b) => shareOf(kind, a) - shareOf(kind, b))
  const { rule, low, high } = texts[kind]
  return {
    rule,
    examples: [[ranked[0], low], [ranked.at(-1), high]].map(([id, [label, cue]]) => ({ step: id, label, cue })),
  }
}

// One sentence to take away at the end.
export function takeaway(kind) {
  const { frames, step } = featureDatasets[kind]
  const ids = frames.map(frame => frame[step])
  if (kind === 'night-lights') {
    const growth = Math.round(100 * (shareOf(kind, ids.at(-1)) / shareOf(kind, ids[0]) - 1))
    return `From ${ids[0]} to ${ids.at(-1)}, the lit part of the picture grew by about ${growth} percent.`
  }
  const [low, high] = soundLesson(kind).examples.map(example => ids.indexOf(example.step) + 1)
  const subject = kind === 'co2' ? 'Hot color' : 'Aerosol color'
  return `${subject} was highest in observation ${high} and lowest in observation ${low}.`
}
