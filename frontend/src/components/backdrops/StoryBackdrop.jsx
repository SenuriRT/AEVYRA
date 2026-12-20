import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { breathingHaze, cityLights, windborneDust } from './scenes'

// Low frame rates are enough for slow movement and leave the processor free for the sound.
const scenes = {
  'night-lights': { create: cityLights, fps: 12 },
  aerosols: { create: windborneDust, fps: 30 },
  co2: { create: breathingHaze, fps: 20 },
}
const MAX_PIXEL_RATIO = 1.5
const STILL_SECONDS = 4.5 // the haze is fully inhaled here, so the reduced-motion picture is not an empty one

export default function StoryBackdrop({ kind }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const canvas = ref.current
    const context = canvas.getContext('2d')
    const section = canvas.parentElement
    const { create, fps } = scenes[kind]
    if (!context) return
    let draw
    let size = ''
    let animation
    let visible = false
    let last = -Infinity

    function paint(seconds) {
      if (!draw) return
      const bounds = section.getBoundingClientRect()
      const progress = reduced ? 1 : Math.min(1, Math.max(0, (window.innerHeight - bounds.top) / Math.max(1, bounds.height)))
      context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
      draw(context, seconds, progress)
    }

    function resize() {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (!width || !height || size === width + 'x' + height) return
      size = width + 'x' + height
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      draw = create({ width, height, compact: width < 768, still: reduced, onChange: () => { if (reduced) paint(STILL_SECONDS) } })
      paint(reduced ? STILL_SECONDS : performance.now() / 1000)
    }

    function advance(now) {
      animation = requestAnimationFrame(advance)
      if (now - last < 1000 / fps - 4) return
      last = now
      paint(now / 1000)
    }

    function update() {
      const run = visible && !reduced && !document.hidden
      if (run && animation === undefined) animation = requestAnimationFrame(advance)
      if (!run && animation !== undefined) {
        cancelAnimationFrame(animation)
        animation = undefined
      }
    }

    const resizing = new ResizeObserver(resize)
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    resizing.observe(canvas)
    visibility.observe(section)
    document.addEventListener('visibilitychange', update)
    return () => {
      resizing.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', update)
      cancelAnimationFrame(animation)
      draw = undefined
    }
  }, [kind, reduced])

  return <div className="story-backdrop" aria-hidden="true"><canvas ref={ref} /></div>
}
