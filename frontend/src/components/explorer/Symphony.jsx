import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Headphones } from 'lucide-react'
import { EarthFrame } from './EarthFrame'
import { ExplorerTabs, ObservationTimeline, PlaybackControls, RegionSelector } from './ExplorerControls'
import ScientificReadout from './ScientificReadout'
import SoundPanel from './SoundPanel'
import SoundLesson from './SoundLesson'
import { useTimeline } from '../../hooks/useTimeline'
import { useSpokenGuide } from '../../hooks/useSpokenGuide'
import { narrate } from '../../data/narration'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { getFeatureFrame } from '../../sonification/adapters/mlFeatures'
import { getRegionView } from '../../data/regionView'
import { mapReferenceFrame } from '../../sonification/mappings/referenceProfiles'
import { useExclusiveSonification } from '../../sonification/hooks/useExclusiveSonification'

const EarthGlobe = lazy(() => import('./EarthGlobe'))

class GlobeBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return <p className="globe-status" role="status">Globe unavailable. Choose a region from the list.</p>
    }
    return this.props.children
  }
}

export default function Symphony({ story, dataset, status, error, retry }) {
  return <section id="experience" className="shell experience section-space" aria-labelledby="experience-title">
    <div className="experience-heading section-heading">
      <h2 id="experience-title">{story.title}</h2>
      {dataset && <span className="instrument-label section-note"><Headphones size={15} aria-hidden="true" /> Explore with sound</span>}
    </div>
    {dataset ? <SymphonyPlayer key={story.path} dataset={dataset} story={story} /> :
      <div className="angular-glass glass-inset">
        {status === 'unavailable' && <p>{story.description}</p>}
        {status === 'loading' && <p role="status">Loading observations…</p>}
        {status === 'error' && <>
          <p role="alert">{error}</p>
          <button type="button" className="quiet-button" onClick={retry}>Retry loading observations</button>
        </>}
      </div>}
  </section>
}

function SymphonyPlayer({ dataset, story }) {
  const { timeline: labels, frameCaption, sonificationId: kind } = story
  const [mode, setMode] = useState('global')
  const [globeRequested, setGlobeRequested] = useState(false)
  const [selected, setSelected] = useState(dataset.regions[0]?.id)
  const timeline = useTimeline(dataset.steps)
  const audio = useExclusiveSonification()
  const reduced = useReducedMotion()
  const region = mode === 'regional' ? selected : 'global'
  const name = mode === 'regional' ? dataset.regions.find(item => item.id === selected)?.name : 'Global Earth'
  const hasFrames = timeline.step !== undefined
  const record = dataset.getRecord(timeline.step, region)
  const globalRecord = dataset.getRecord(timeline.step)
  const frame = getFeatureFrame(kind, timeline.step, region)
  const frameKey = region + '-' + timeline.step
  // Regional views are a zoomed window of the global image; a CO₂ region facing away from the camera has none.
  const regionInfo = mode === 'regional' && kind ? getRegionView(kind, timeline.step, region) : null
  const regionView = regionInfo?.status === 'ok' ? regionInfo.view : undefined
  const hiddenNote = regionInfo?.status === 'hidden'
    ? name + ' faces away from the camera in this frame (' + Math.round(100 * regionInfo.visibleFraction) + '% visible), so it has no regional values.'
    : undefined
  const regionNote = hiddenNote ?? (regionView?.approximate ? 'The globe rotates, so this window and its region edges are approximate.' : undefined)
  const narration = hasFrames ? narrate(kind, timeline.step, region) : null
  const guide = useSpokenGuide()
  const stepLabel = hasFrames ? labels.format(timeline.step) : ''
  const mappings = useMemo(() => new Map(dataset.steps.map(step => [
    step, mapReferenceFrame(kind, getFeatureFrame(kind, step, region)),
  ])), [dataset.steps, kind, region])
  const controls = useRef(mappings)
  useLayoutEffect(() => { controls.current = mappings }, [mappings])
  const { schedule } = timeline
  const controlsAt = useCallback(position => controls.current.get(schedule.at(position).step) ?? null, [schedule])
  // The sound travels left to right with the scanner line, which uses this same progress.
  const scanAt = useCallback(position => schedule.at(position).progress, [schedule])

  // With the spoken guide on, the music waits after each observation while it is described.
  const { isOn: guideOn, say } = guide
  const currentRegion = useRef(region)
  useLayoutEffect(() => { currentRegion.current = region }, [region])
  const holdAfter = useCallback(position => guideOn() ? schedule.endOf(position) : null, [guideOn, schedule])
  const describeHeard = useCallback(position => {
    const heard = narrate(kind, schedule.at(position).step, currentRegion.current)
    return heard && say(heard.spoken)
  }, [kind, schedule, say])

  const nextImage = dataset.getRecord(timeline.next, region)?.image ?? dataset.getRecord(timeline.next)?.image
  useEffect(() => {
    if (!nextImage) return
    const image = new Image()
    image.src = nextImage.src
  }, [nextImage])

  // Once the player is on screen, the first seconds of music are prepared so Play answers quickly.
  const panel = useRef(null)
  const [onScreen, setOnScreen] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { rootMargin: '300px' })
    observer.observe(panel.current)
    return () => observer.disconnect()
  }, [])
  const { prepare, status } = audio
  const { offset, speed } = timeline
  useEffect(() => {
    if (!onScreen || !kind || status !== 'idle') return
    const timer = setTimeout(() => prepare('changing', kind, { controlsAt, scanAt, offset, duration: schedule.duration, speed }), 400)
    return () => clearTimeout(timer)
  }, [onScreen, kind, status, prepare, controlsAt, scanAt, offset, schedule, speed, mappings, audio.mutedLayers])

  async function toggleTimeline() {
    if (timeline.playing) {
      audio.pause()
      guide.stop()
      timeline.pause(audio.elapsed())
      return
    }
    if (audio.status === 'loading') {
      audio.stop()
      return
    }
    if (!kind) return
    const started = audio.status === 'paused' ? audio.resume() : await audio.start(
      'changing', frame, kind, {
        controlsAt, scanAt, offset: timeline.offset, duration: schedule.duration, speed: timeline.speed,
        holdAfter, onHold: describeHeard, onEnd: timeline.finish,
        onInterrupt(position) {
          guide.stop()
          timeline.pause(position)
        },
      },
    )
    if (started) timeline.play(audio.elapsed)
  }

  function stopAudio() {
    timeline.pause(timeline.playing ? audio.elapsed() : undefined)
    audio.stop()
    guide.stop()
  }

  function selectStep(step) {
    const offset = schedule.offsetOf(step)
    if (offset == null) return
    guide.stop()
    if (timeline.playing || audio.status === 'paused') audio.seek(offset)
    else audio.stop()
    timeline.update(offset)
  }

  function selectSpeed(speed) {
    audio.setSpeed(speed)
    timeline.setSpeed(speed)
  }

  function selectMode(nextMode) {
    setMode(nextMode)
    if (nextMode === 'regional') setGlobeRequested(true)
  }

  const regional = mode === 'regional'
  const image = regional ? record?.image ?? globalRecord?.image : hasFrames ? record?.image : story.cover
  const caption = regional
    ? regionView ? name + ' · zoomed from the global image' : 'Global image · regional analysis'
    : frameCaption
  const player = <div className="explorer-player">
    <div className="player-stage">
      <EarthFrame key={frameKey} image={image} step={timeline.step} stepLabel={stepLabel}
        scannerRef={timeline.scannerRef} regionId={region} demo={dataset.demo} caption={caption}
        view={regionView} note={regionNote} />
      {hasFrames && <ObservationTimeline step={timeline.step} steps={dataset.steps} labels={labels} onSelect={selectStep}
        getRecord={step => dataset.getRecord(step, region)} />}
      <PlaybackControls timeline={{ ...timeline, select: selectStep, setSpeed: selectSpeed }} labels={labels}
        status={audio.status} onToggle={toggleTimeline} onStop={stopAudio}
        muted={audio.muted} hasAudio={Boolean(kind)} onMute={() => audio.setMuted(!audio.muted)} />
      {narration && <div className="sound-guide">
        <p role="status" aria-atomic="true" aria-live={guide.enabled && timeline.playing ? 'off' : 'polite'}>
          <strong>{regional ? name + ', ' : ''}{stepLabel}.</strong> {narration.caption}
        </p>
        {guide.supported && <button className="quiet-button" type="button" aria-pressed={guide.enabled} onClick={() => guide.setEnabled(!guide.enabled)}>
          Spoken guide: {guide.enabled ? 'On' : 'Off'}
        </button>}
      </div>}
      {kind && <SoundPanel audio={audio} kind={kind} available={Boolean(frame)} availabilityExplained={Boolean(hiddenNote)} reduced={reduced} />}
    </div>
  </div>

  return <div className="angular-panel angular-glass glass-sweep" ref={panel}>
    {kind && <SoundLesson kind={kind} labels={labels} />}
    <div className="explorer-top">
      <ExplorerTabs mode={mode} onChange={selectMode} regionalAvailable={dataset.regions.length > 0}
        globalLabel={kind ? 'Listen to Earth' : hasFrames ? 'Global View' : 'Preview'} />
    </div>

    <div className="explorer-content">
      <div id="explorer-global" role="tabpanel" aria-labelledby="tab-global" hidden={regional} tabIndex={0}>
        {!regional && player}
      </div>

      <div id="explorer-regional" role="tabpanel" aria-labelledby="tab-regional" className="regional-layout" hidden={!regional}>
        <div className="region-selection angular-glass glass-inset">
          <RegionSelector regions={dataset.regions} selected={selected} onSelect={setSelected} />
          <div className="globe-viewport">
            {globeRequested && <GlobeBoundary>
              <Suspense fallback={<p className="globe-status" role="status">Loading interactive globe…</p>}>
                <EarthGlobe mode={mode} texture={dataset.globeTexture} regions={dataset.regions} selected={selected} onSelect={setSelected} reduced={reduced} />
              </Suspense>
            </GlobeBoundary>}
          </div>
        </div>
        {regional && player}
      </div>

      <div className="explorer-data">
        <ScientificReadout story={story} record={record} name={name} stepLabel={stepLabel} description={dataset.description || dataset.title} />
      </div>
    </div>
  </div>
}
