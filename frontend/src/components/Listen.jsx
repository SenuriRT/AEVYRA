import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Image as ImageIcon, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { earthStories } from '../data/earthStories'
import { pictureOf, soundLesson, takeaway } from '../data/lessons'
import { narrate } from '../data/narration'
import { readingTime, speak, speechSupported, stopSpeaking } from '../services/speech'
import { featureDatasets, getFeatureFrame } from '../sonification/adapters/mlFeatures'
import { unlockPlayback } from '../sonification/audio/audioContext'
import { useExclusiveSonification } from '../sonification/hooks/useExclusiveSonification'
import { useHaptics } from '../sonification/hooks/useHaptics'
import { LESSON_SECONDS } from './explorer/SoundLesson'
import { Brand } from './Layout'

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const stepsOf = kind => featureDatasets[kind].frames.map(frame => frame[featureDatasets[kind].step])

function requestedStory() {
  const id = new URLSearchParams(window.location.search).get('story')
  return earthStories.find(story => story.sonificationId === id) ?? earthStories[0]
}

// A tour for the ears. Each observation is named first and heard afterwards, so speech never covers the sound.
// Every clip opens on the same chord: only the data makes one observation sound different from another.
export default function Listen() {
  const [story, setStory] = useState(requestedStory)
  const [teach, setTeach] = useState(true)
  const [voice, setVoice] = useState(speechSupported ? 'app' : 'reader')
  const [playing, setPlaying] = useState(false)
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState('')
  const audio = useExclusiveSonification()
  const haptics = useHaptics()
  const run = useRef(0) // each new action makes the previous tour stop
  const taught = useRef(new Set())
  const kind = story.sonificationId
  const steps = stepsOf(kind)

  useEffect(() => {
    document.title = 'Listen mode | AEVYRA'
    return () => {
      run.current += 1
      stopSpeaking()
    }
  }, [])

  async function say(text) {
    setMessage(text)
    await (voice === 'app' ? speak(text) : wait(readingTime(text)))
  }

  function playClip(step) {
    return new Promise(resolve => {
      void audio.start('changing', getFeatureFrame(kind, step), kind, {
        duration: LESSON_SECONDS, onEnd: () => resolve(true), onInterrupt: () => resolve(false),
      }).then(started => { if (!started) resolve(false) })
    })
  }

  function halt() {
    run.current += 1
    stopSpeaking()
    audio.stop()
    setPlaying(false)
  }

  async function play(from) {
    halt()
    const token = run.current
    const stopped = () => run.current !== token
    void unlockPlayback() // phones only allow sound that is started directly by the tap
    setPlaying(true)
    setIndex(from)

    async function present(text, step) {
      await say(text)
      if (stopped()) return false
      const heard = await playClip(step)
      if (stopped()) return false
      if (!heard) {
        setPlaying(false)
        return false
      }
      await wait(500)
      return !stopped()
    }

    if (from === 0 && teach && !taught.current.has(kind)) {
      const lesson = soundLesson(kind)
      await say(`This is ${story.headline}. First, let’s learn the sound. ${lesson.rule}`)
      if (stopped()) return
      for (const { step, label, cue } of lesson.examples) if (!await present(`${label}. ${cue}`, step)) return
      taught.current.add(kind)
      await say(`Now you know the sound. Here is the full story, in ${steps.length} ${kind === 'night-lights' ? 'years' : 'pictures'}.`)
      if (stopped()) return
    }
    for (let i = from; i < steps.length; i++) {
      setIndex(i)
      if (!await present(narrate(kind, steps[i]).spoken, steps[i])) return
    }
    await say(`That is the whole story. ${takeaway(kind)}`)
    if (stopped()) return
    setPlaying(false)
    setIndex(0)
  }

  async function describePicture() {
    halt()
    await say(pictureOf(kind))
  }

  function choose(next) {
    halt()
    setStory(next)
    setIndex(0)
    setMessage('')
  }

  const previous = () => void play(Math.max(0, index - 1))
  const next = () => void play(Math.min(steps.length - 1, index + 1))
  const repeat = () => void play(index)
  const position = kind === 'night-lights' ? String(steps[index]) : 'Observation ' + (index + 1)

  // Shortcuts work only while the main button has focus, so they never clash with a screen reader or the browser.
  function onShortcut(event) {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const action = { ArrowLeft: previous, ArrowRight: next, r: repeat, d: describePicture }[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    if (!action) return
    event.preventDefault()
    void action()
  }

  return <>
    <a className="skip-link" href="#listen-play">Skip to the Play button</a>
    <header className="site-header"><div className="shell listen-header">
      <Brand />
      <a className="text-link" href={story.path}><ArrowLeft size={15} aria-hidden="true" /> Visual version</a>
    </div></header>
    <main id="main" className="shell listen" tabIndex={-1}>
      <h1>Listen mode</h1>
      <p className="listen-intro">Hear how Earth changes, with every step spoken aloud. Choose a story and press Play. You do not need to see the screen.</p>

      <fieldset className="listen-choices">
        <legend>Story</legend>
        {earthStories.map(item => <label key={item.path}>
          <input type="radio" name="story" checked={item === story} onChange={() => choose(item)} /> <span>{item.title}</span>
        </label>)}
      </fieldset>

      <button id="listen-play" type="button" className="listen-play" aria-describedby="listen-keys"
        aria-keyshortcuts="ArrowLeft ArrowRight R D" onClick={() => playing ? halt() : void play(index)} onKeyDown={onShortcut}>
        {playing ? <Pause size={44} fill="currentColor" aria-hidden="true" /> : <Play size={44} fill="currentColor" aria-hidden="true" />}
        <span>{playing ? 'Pause' : 'Play'} {story.title}</span>
      </button>
      <p id="listen-keys" className="listen-keys">On this button: left and right arrows change the {kind === 'night-lights' ? 'year' : 'observation'}, R repeats, D describes the picture.</p>

      <div className="listen-controls" role="group" aria-label="Tour controls">
        <button type="button" onClick={previous} disabled={index === 0}><SkipBack size={20} aria-hidden="true" /> Previous</button>
        <button type="button" onClick={repeat}><RotateCcw size={20} aria-hidden="true" /> Repeat {position}</button>
        <button type="button" onClick={next} disabled={index === steps.length - 1}><SkipForward size={20} aria-hidden="true" /> Next</button>
        <button type="button" onClick={() => void describePicture()}><ImageIcon size={20} aria-hidden="true" /> Describe the picture</button>
      </div>

      <p className="listen-message" role="status" aria-atomic="true" aria-live={voice === 'app' ? 'off' : 'polite'}>{message || 'Ready.'}</p>
      {audio.error && <p className="sound-status" role="alert">{audio.error}</p>}

      <fieldset className="listen-choices">
        <legend>Options</legend>
        <label><input type="checkbox" checked={teach} onChange={event => setTeach(event.target.checked)} /> <span>Teach me the sound first</span></label>
        {haptics.supported && <label><input type="checkbox" checked={haptics.enabled} onChange={event => haptics.setEnabled(event.target.checked)} /> <span>Vibrate with the notes</span></label>}
      </fieldset>
      <fieldset className="listen-choices">
        <legend>Who speaks?</legend>
        <label><input type="radio" name="voice" disabled={!speechSupported} checked={voice === 'app'} onChange={() => { halt(); setVoice('app') }} /> <span>This page’s voice</span></label>
        <label><input type="radio" name="voice" checked={voice === 'reader'} onChange={() => { halt(); setVoice('reader') }} /> <span>My screen reader</span></label>
      </fieldset>
    </main>
  </>
}
