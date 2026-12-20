// Quiet canvas backgrounds, one per story. They are decoration only and carry no data.
// Each factory returns draw(context, seconds, progress); progress (0..1) is how far the section has been scrolled.

const TAU = 2 * Math.PI
const clamp = value => Math.min(1, Math.max(0, value))

function createRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function softDot(size, rgb) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, `rgba(${rgb},1)`)
  gradient.addColorStop(0.4, `rgba(${rgb},.42)`)
  gradient.addColorStop(1, `rgba(${rgb},0)`)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  return canvas
}

// The World After Dark: towns seen from orbit, joined by faint roads, lighting up while you scroll.
export function cityLights({ width, height, compact }) {
  const random = createRandom(2012)
  const bell = () => (random() + random() + random() - 1.5) / 1.5
  const columns = compact ? 3 : 6
  const rows = 4
  const reach = Math.min(width, height)
  const towns = Array.from({ length: columns * rows }, (_, i) => ({
    x: width * ((i % columns) + 0.5 + 0.8 * (random() - 0.5)) / columns,
    y: height * (Math.floor(i / columns) + 0.5 + 0.8 * (random() - 0.5)) / rows,
    size: 0.35 + 0.65 * random() ** 2,
    wakes: 0.62 * random(),
  }))
  const lights = []
  const roads = []
  const addLight = (x, y, wakes, strength) => lights.push({
    x, y, wakes, strength, size: random() < 0.12 ? 2 : 1.2, phase: TAU * random(),
    color: random() < 0.72 ? '255,196,120' : '255,232,200',
  })

  for (const town of towns) {
    const count = Math.round((compact ? 20 : 44) * town.size)
    for (let i = 0; i < count; i++) {
      const spread = reach * 0.13 * town.size
      const x = bell() * spread
      const y = bell() * spread
      addLight(town.x + x, town.y + y, town.wakes + 0.12 * random(), 1 - 0.6 * clamp(Math.hypot(x, y) / spread))
    }
    const neighbours = towns.filter(other => other !== town)
      .sort((a, b) => Math.hypot(a.x - town.x, a.y - town.y) - Math.hypot(b.x - town.x, b.y - town.y)).slice(0, 2)
    for (const other of neighbours) {
      if (roads.some(road => road.from === other && road.to === town)) continue
      const road = {
        from: town, to: other, wakes: Math.max(town.wakes, other.wakes),
        bendX: (town.x + other.x) / 2 + 60 * (random() - 0.5), bendY: (town.y + other.y) / 2 + 60 * (random() - 0.5),
      }
      roads.push(road)
      const steps = Math.round(Math.hypot(other.x - town.x, other.y - town.y) / 26)
      for (let i = 1; i < steps; i++) {
        const t = i / steps
        const bend = 2 * t * (1 - t)
        addLight((1 - t) ** 2 * town.x + bend * road.bendX + t * t * other.x,
          (1 - t) ** 2 * town.y + bend * road.bendY + t * t * other.y, road.wakes + 0.1 * t, 0.34)
      }
    }
  }
  const glow = softDot(128, '255,176,92')

  return (context, seconds, progress) => {
    const lit = wakes => clamp((progress + 0.24 - wakes) / 0.09)
    context.lineWidth = 1
    for (const road of roads) {
      context.strokeStyle = `rgba(255,190,120,${0.07 * lit(road.wakes)})`
      context.beginPath()
      context.moveTo(road.from.x, road.from.y)
      context.quadraticCurveTo(road.bendX, road.bendY, road.to.x, road.to.y)
      context.stroke()
    }
    for (const town of towns) {
      const radius = reach * 0.2 * town.size
      context.globalAlpha = 0.13 * lit(town.wakes)
      context.drawImage(glow, town.x - radius, town.y - radius, 2 * radius, 2 * radius)
    }
    context.globalAlpha = 1
    for (const light of lights) {
      const on = lit(light.wakes)
      if (!on) continue
      const shimmer = 0.88 + 0.12 * Math.sin(seconds * 0.9 + light.phase)
      context.fillStyle = `rgba(${light.color},${0.78 * on * light.strength * shimmer})`
      context.fillRect(light.x, light.y, light.size, light.size)
    }
  }
}

// A dotted world map sampled from the Blue Marble texture that the globe already uses.
function dottedMap(width, height, onReady) {
  const image = new Image()
  image.onload = () => {
    const step = width < 768 ? 9 : 12
    const mapWidth = Math.max(width, height * 1.25)
    const columns = Math.round(mapWidth / step)
    const rows = Math.round(columns / 2)
    const sample = document.createElement('canvas')
    sample.width = columns
    sample.height = rows
    const reader = sample.getContext('2d', { willReadFrequently: true })
    reader.drawImage(image, 0, 0, columns, rows)
    const { data } = reader.getImageData(0, 0, columns, rows)
    const map = document.createElement('canvas')
    map.width = width
    map.height = height
    const context = map.getContext('2d')
    context.fillStyle = 'rgba(190,205,214,.34)'
    const left = (width - columns * step) / 2
    const top = (height - rows * step) / 2
    for (let i = 0; i < columns * rows; i++) {
      const [red, , blue] = data.subarray(4 * i, 4 * i + 3)
      if (blue > red * 1.25) continue // ocean
      context.fillRect(left + (i % columns) * step, top + Math.floor(i / columns) * step, 1.5, 1.5)
    }
    onReady(map)
  }
  image.src = '/media/earth-map.webp'
}

// The Invisible Travelers: particles carried sideways on curved winds. The four muted tints are the legend's groups.
export function windborneDust({ width, height, compact, still, onChange }) {
  const random = createRandom(5572)
  const tints = ['122,166,214', '214,138,184', '222,146,96', '132,190,140'] // sea salt, dust, smoke, sulfates
  const particles = Array.from({ length: compact ? 110 : 320 }, (_, i) => ({
    x: width * random(), y: height * random(), tint: i % tints.length, pace: 0.5 + 0.8 * random(), grain: 1 + 1.2 * random(),
  }))
  const eddies = [[0.27, 0.34, 1], [0.72, 0.64, -1]].map(([x, y, turn]) => ({ x: x * width, y: y * height, turn }))
  const reach = 0.2 * Math.min(width, height)
  let map
  let last
  dottedMap(width, height, result => { map = result; onChange() })

  function wind(x, y, seconds) {
    let u = 24 + 10 * Math.sin(y / 130 + seconds * 0.05)
    let v = 11 * Math.sin(x / 210 + y / 320 + seconds * 0.07)
    for (const eddy of eddies) {
      const dx = (x - eddy.x) / reach
      const dy = (y - eddy.y) / reach
      const pull = 30 * eddy.turn * Math.exp(-(dx * dx + dy * dy))
      u -= pull * dy
      v += pull * dx
    }
    return [u, v]
  }

  return (context, seconds) => {
    if (map) context.drawImage(map, 0, 0)
    const elapsed = still || last === undefined ? 0 : Math.min(0.1, seconds - last)
    last = seconds
    const tails = tints.map(() => new Path2D())
    const grains = tints.map(() => new Path2D())
    for (const particle of particles) {
      const [u, v] = wind(particle.x, particle.y, seconds)
      particle.x += u * particle.pace * elapsed
      particle.y += v * particle.pace * elapsed
      if (particle.x > width + 20) { particle.x = -10; particle.y = height * random() }
      if (particle.y < -20) particle.y = height + 10
      else if (particle.y > height + 20) particle.y = -10
      // A long, barely visible tail shows the wind; the grain itself is a small dot.
      tails[particle.tint].moveTo(particle.x - 0.9 * u * particle.pace, particle.y - 0.9 * v * particle.pace)
      tails[particle.tint].lineTo(particle.x, particle.y)
      grains[particle.tint].rect(particle.x - 0.7, particle.y - 0.7, particle.grain, particle.grain)
    }
    context.lineWidth = 0.8
    tails.forEach((tail, i) => {
      context.strokeStyle = `rgba(${tints[i]},.13)`
      context.stroke(tail)
      context.fillStyle = `rgba(${tints[i]},.62)`
      context.fill(grains[i])
    })
  }
}

// The Breath of Our Planet: rust-coloured haze that rises slowly and swells and settles together.
export function breathingHaze({ width, height, compact }) {
  const random = createRandom(5196)
  const tints = ['168,84,44', '128,70,44', '190,112,62'].map(rgb => softDot(160, rgb))
  const reach = Math.min(width, height)
  const clouds = Array.from({ length: compact ? 9 : 18 }, () => ({
    x: width * random(), y: random(), radius: reach * (0.16 + 0.24 * random()),
    rise: 0.006 + 0.006 * random(), alpha: 0.1 + 0.1 * random(), tint: tints[Math.floor(3 * random())], phase: 0.9 * random(),
  }))
  const motes = Array.from({ length: compact ? 30 : 80 }, () => ({
    x: width * random(), y: random(), radius: 1.4 + 2.6 * random(),
    rise: 0.010 + 0.012 * random(), alpha: 0.2 + 0.3 * random(), tint: tints[Math.floor(3 * random())], phase: 0.9 * random(),
  }))
  const breathe = (seconds, phase) => 0.5 - 0.5 * Math.cos(TAU * seconds / 9 - phase)

  return (context, seconds) => {
    for (const layer of [clouds, motes]) {
      for (const puff of layer) {
        const breath = breathe(seconds, puff.phase)
        const radius = puff.radius * (0.82 + 0.36 * breath)
        const margin = puff.radius * 1.2
        const travel = (((puff.y - puff.rise * seconds) % 1) + 1) % 1
        const y = travel * (height + 2 * margin) - margin
        const x = width / 2 + (puff.x - width / 2) * (1 + 0.035 * breath) // the whole field widens as it inhales
        context.globalAlpha = puff.alpha * (0.5 + 0.5 * breath)
        context.drawImage(puff.tint, x - radius, y - radius, 2 * radius, 2 * radius)
      }
    }
    context.globalAlpha = 1
  }
}
