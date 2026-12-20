import { renderPlan } from './render.js'

self.onmessage = ({ data: { id, plan, rate } }) => {
  try {
    const channels = renderPlan(plan, rate)
    self.postMessage({ id, channels }, channels.map(channel => channel.buffer))
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
}
