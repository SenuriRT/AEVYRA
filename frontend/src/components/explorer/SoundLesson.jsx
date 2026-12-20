import { useMemo, useState } from 'react'
import { Play, Square } from 'lucide-react'
import { ObservationImage } from './EarthFrame'
import { soundLesson } from '../../data/lessons'
import { getFeatureFrame } from '../../sonification/adapters/mlFeatures'
import { useExclusiveSonification } from '../../sonification/hooks/useExclusiveSonification'

export const LESSON_SECONDS = 4.5 // two phrases

// Two buttons that play the observations with the least and the most of what the sound follows.
export function SoundExamples({ kind, labels, imageOf }) {
  const audio = useExclusiveSonification()
  const [playing, setPlaying] = useState(null)
  const lesson = useMemo(() => soundLesson(kind), [kind])

  function toggle(step) {
    if (playing === step) {
      audio.stop()
      setPlaying(null)
      return
    }
    audio.stop()
    setPlaying(step)
    const finish = () => setPlaying(current => current === step ? null : current)
    void audio.start('changing', getFeatureFrame(kind, step), kind, { duration: LESSON_SECONDS, onEnd: finish, onInterrupt: finish })
  }

  return <div className="sound-examples">
    <ul>
      {lesson.examples.map(({ step, label, cue }) => {
        const active = playing === step
        return <li key={label}>
          {imageOf && <ObservationImage image={imageOf(step)} className="example-image" />}
          <button type="button" className="lesson-button" aria-label={`${active ? 'Stop' : 'Play'} example: ${label}, ${labels.format(step)}`}
            aria-describedby={'lesson-cue-' + step} data-playing={active || undefined} onClick={() => toggle(step)}>
            {active ? <Square size={15} fill="currentColor" aria-hidden="true" /> : <Play size={15} fill="currentColor" aria-hidden="true" />}
            <span><strong>{label}</strong><small>{labels.format(step)}</small></span>
          </button>
          <p id={'lesson-cue-' + step}>{cue}</p>
        </li>
      })}
    </ul>
    {audio.error && <p className="sound-status" role="alert">{audio.error}</p>}
  </div>
}

export default function SoundLesson({ kind, labels }) {
  return <section className="sound-lesson" aria-labelledby="sound-lesson-title">
    <div>
      <h3 id="sound-lesson-title">First, learn the sound</h3>
      <p>{soundLesson(kind).rule}</p>
    </div>
    <SoundExamples kind={kind} labels={labels} />
  </section>
}
