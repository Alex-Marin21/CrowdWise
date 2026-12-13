import * as THREE from 'three'
import { FOV, GROUND_Y, HOME, LEVELS, PEOPLE_PER_DOT, placeCamera, toWorld } from './space.js'

// The map for browsers without WebGL: a picture of the same 3D scene (public/command-map.jpg, taken from
// HOME by bake.js) with the people and the arrows drawn on top. Same functions as parkScene.js.
const PICTURE = { w: 2400, h: 1350 }
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = reject
  img.src = src
})

function sprite(color, hard) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, color)
  if (hard) {
    // a person: white edge, like in parkScene.js
    g.addColorStop(0.58, color)
    g.addColorStop(0.72, '#ffffff')
    g.addColorStop(0.88, '#ffffff')
    g.addColorStop(1, '#ffffff00')
  } else {
    g.addColorStop(0.35, `${color}66`)
    g.addColorStop(1, `${color}00`)
  }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return c
}

export async function createParkPicture(canvas, zones, spots) {
  const ctx = canvas.getContext('2d')
  const picture = await loadImage('/command-map.jpg')
  const camera = new THREE.PerspectiveCamera(FOV, PICTURE.w / PICTURE.h, 1, 700)
  camera.updateProjectionMatrix()
  placeCamera(camera, HOME)
  const onPicture = (point, height = 0) => {
    const v = toWorld(point, height)
    const far = v.distanceTo(camera.position)
    v.project(camera)
    return [((v.x + 1) / 2) * PICTURE.w, ((1 - v.y) / 2) * PICTURE.h, far]
  }
  const dots = Object.fromEntries(Object.entries(LEVELS).map(([l, c]) => [l, sprite(c, true)]))
  const glow = Object.fromEntries(Object.entries(LEVELS).map(([l, c]) => [l, sprite(c, false)]))
  const places = zones.map((z) => {
    const s = spots[z.id]
    const at = []
    for (let i = 0; i < s.length; i += 2) at.push(onPicture([s[i], s[i + 1]], GROUND_Y + 0.2))
    const near = at.slice(0, 200)
    const middle = [0, 1].map((k) => near.reduce((sum, p) => sum + p[k], 0) / near.length)
    return { id: z.id, at, middle, size: 330 + Math.sqrt(z.capacity) * 2.4, shown: 0, goal: 0, level: 'low', density: 0, faded: false }
  })
  let flows = []
  let raining = false
  let dirty = true
  const size = { w: 0, h: 0 }
  let fit = { k: 1, x: 0, y: 0 }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h || (w === size.w && h === size.h)) return
    Object.assign(size, { w, h })
    const ratio = Math.min(window.devicePixelRatio, 1.5)
    canvas.width = w * ratio
    canvas.height = h * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const k = Math.max(w / PICTURE.w, h / PICTURE.h)
    fit = { k, x: (w - PICTURE.w * k) / 2, y: (h - PICTURE.h * k) / 2 }
    dirty = true
  }

  return {
    movable: false,
    setZones(states, focus) {
      for (const p of places) {
        const s = states[p.id]
        if (!s) continue
        Object.assign(p, { goal: s.count / PEOPLE_PER_DOT, level: s.level, density: s.density, faded: Boolean(focus && !focus.includes(p.id)) })
      }
      dirty = true
    },
    setFlows(lines) {
      flows = lines.map((l) => l.map((p) => onPicture(p, GROUND_Y + 0.25)))
      dirty = true
    },
    setBeam() {},
    setRain(r) {
      raining = r
      dirty = true
    },
    flyTo() {},
    zoom() {},
    project(point, height = 0) {
      const [x, y] = onPicture(point, height)
      return [x * fit.k + fit.x, y * fit.k + fit.y]
    },
    frame(seconds, dt) {
      resize()
      if (!size.w) return
      const near = 1 - Math.exp(-dt * 2.2)
      for (const p of places) {
        if (Math.abs(p.goal - p.shown) < 0.5) continue
        p.shown += (p.goal - p.shown) * near
        dirty = true
      }
      const animated = !still && (flows.length || raining)
      if (!dirty && !animated) return
      dirty = false
      ctx.save()
      ctx.translate(fit.x, fit.y)
      ctx.scale(fit.k, fit.k)
      ctx.globalAlpha = 1
      ctx.drawImage(picture, 0, 0, PICTURE.w, PICTURE.h)
      ctx.globalCompositeOperation = 'multiply'
      for (const p of places) {
        ctx.globalAlpha = Math.min(p.density, 1) * 0.5 * (p.faded ? 0.55 : 1)
        ctx.drawImage(glow[p.level], p.middle[0] - p.size / 2, p.middle[1] - p.size / 4, p.size, p.size / 2)
      }
      ctx.globalCompositeOperation = 'source-over'
      for (const p of places) {
        ctx.globalAlpha = p.faded ? 0.5 : 1
        const n = Math.min(p.at.length, Math.round(p.shown))
        for (let i = 0; i < n; i++) {
          const [x, y, far] = p.at[i]
          const r = 1150 / far
          ctx.drawImage(dots[p.level], x - r / 2, y - r / 2, r, r)
        }
      }
      ctx.globalAlpha = 1
      ctx.lineCap = ctx.lineJoin = 'round'
      for (const line of flows) {
        const path = new Path2D()
        line.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
        ctx.setLineDash([])
        ctx.strokeStyle = 'rgba(109,40,217,.8)'
        ctx.lineWidth = flows.length > 6 ? 10 : 17
        ctx.stroke(path)
        ctx.setLineDash([12, 26])
        ctx.lineDashOffset = still ? 0 : -seconds * 60
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = flows.length > 6 ? 5 : 8
        ctx.stroke(path)
      }
      ctx.setLineDash([])
      ctx.restore()
      if (raining) {
        ctx.strokeStyle = 'rgba(70,90,125,.3)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let i = 0; i < 260; i++) {
          const x = (i * 197.3) % size.w
          const y = (i * 91.7 + (still ? 0 : seconds * 620)) % size.h
          ctx.moveTo(x, y)
          ctx.lineTo(x - 2, y + 13)
        }
        ctx.stroke()
      }
    },
    dispose() {},
  }
}
