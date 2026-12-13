import * as THREE from 'three'
import { EXTRA_ALLEYS, WALKWAYS } from '../../map/paths.js'
import { createNightScene } from './nightScene.js'
import { GROUND_Y, PEOPLE_PER_DOT, toWorld } from './space.js'

// Only for development: makes spots.json (where people can stand) and public/command-night.jpg (the picture for
// browsers without WebGL). Needed again only when the 3D model, the light or HOME changes:
// npm run dev, open command.html?bake in a 2400 x 1350 window, save window.baked.spots as spots.json, then call
// window.baked.draw() and take a screenshot of the page (some browsers return noise when a canvas is exported).
// Looks at the 3D model from above, keeps the free ground (no roofs, no trees) and gives it to the zones.
// The result is saved as spots.json: { zone_id: [x, y, x, y, ...] }, in the order the places fill up.
const FESTIVAL = [[775, 215], [1560, 225], [1690, 265], [1765, 320], [1780, 420], [1785, 900], [1730, 925], [790, 925], [770, 900]]

// where the public of each place really stands: [x, y, radius x, radius y] on the map
const PUBLIC = {
  nibiru_arena: [1290, 700, 135, 95], central_stage: [1590, 430, 110, 75], beer_garden: [885, 375, 65, 60], comedy_club: [1470, 690, 62, 30],
  nibiru_square: [1415, 555, 80, 75], food_court: [1330, 440, 160, 75], fashion_street: [1640, 590, 85, 130], hype_play: [1515, 765, 75, 60],
  amusement_park: [1040, 310, 105, 50], planet_park: [1010, 640, 200, 180], sports_courts: [1170, 410, 55, 55], roller_rink: [880, 505, 45, 40],
  medical: [835, 470, 25, 25], entrance_nw: [800, 245, 45, 38], entrance_se: [1660, 880, 70, 35], camping: [960, 110, 190, 60], parking_bus: [380, 170, 200, 70],
}

const inside = (p, poly) => {
  let r = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [poly[i], poly[j]]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) r = !r
  }
  return r
}

export function bakeSpots(view, zones) {
  // height of everything, seen from above: 1 px = 1 map px
  const [w, h] = [1920, 1008]
  const top = new THREE.OrthographicCamera(-w / 20, w / 20, h / 20, -h / 20, 0, 100)
  top.position.copy(toWorld([w / 2, h / 2], 60))
  top.up.set(0, 0, -1)
  top.lookAt(toWorld([w / 2, h / 2]))
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType })
  const paint = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float y; void main() { vec4 p = modelMatrix * vec4(position, 1.0); y = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'varying float y; void main() { gl_FragColor = vec4(y, 0.0, 0.0, 1.0); }',
  })
  const only = new THREE.Scene()
  only.overrideMaterial = paint
  for (const m of view.solid) only.add(m.clone())
  view.renderer.setRenderTarget(target)
  view.renderer.render(only, top)
  const px = new Float32Array(w * h * 4)
  view.renderer.readRenderTargetPixels(target, 0, 0, w, h, px)
  view.renderer.setRenderTarget(null)
  const height = (x, y) => px[((h - 1 - y) * w + x) * 4]
  const free = (x, y) => height(x, y) > -0.5 && height(x, y) < GROUND_Y + 0.12

  const alleys = [...Object.values(WALKWAYS), ...EXTRA_ALLEYS]
  const toAlley = (p) => Math.min(...alleys.flatMap((l) => l.slice(1).map((b, i) => {
    const a = l[i]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(a[0] + k * dx - p[0], a[1] + k * dy - p[1])
  })))

  const spots = {}
  const taken = new Set()
  for (const z of [...zones].sort((a, b) => a.capacity - b.capacity)) {
    const [cx, cy, rx, ry] = PUBLIC[z.id]
    const want = Math.ceil((z.capacity * 1.3) / PEOPLE_PER_DOT)
    const places = []
    for (let grow = 1; places.length < want * 1.4 && grow < 1.6; grow += 0.1) {
      places.length = 0
      for (let y = Math.round(cy - ry * grow); y < cy + ry * grow; y += 2) for (let x = Math.round(cx - rx * grow); x < cx + rx * grow; x += 2) {
        const r = Math.hypot((x - cx) / rx, (y - cy) / ry)
        if (r > grow || x < 2 || y < 2 || x > w - 3 || y > h - 3) continue
        if (z.type !== 'outside' && !inside([x, y], FESTIVAL)) continue
        if (taken.has(`${x},${y}`) || !free(x, y) || !free(x + 2, y) || !free(x, y + 2) || !free(x - 2, y) || !free(x, y - 2)) continue
        // the middle and the alleys fill up first, the rest at random
        places.push([x, y, z.type === 'stage' ? r * 0.9 + Math.random() * 1.1 : r * 0.4 + Math.random() * 1.3 + Math.min(toAlley([x, y]) / 60, 1) * 0.7])
      }
    }
    places.sort((a, b) => a[2] - b[2])
    spots[z.id] = []
    for (let i = 0; i < want; i++) {
      const p = places[i % places.length]
      if (i < places.length) taken.add(`${p[0]},${p[1]}`)
      spots[z.id].push(+(p[0] + Math.random() * 2 - 1).toFixed(1), +(p[1] + Math.random() * 2 - 1).toFixed(1))
    }
  }
  return spots
}

export async function bakePage(zones) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:2400px;height:1350px'
  document.body.replaceChildren(canvas)
  const view = await createNightScene(canvas, zones, null)
  window.baked = {
    spots: bakeSpots(view, zones),
    draw: () => requestAnimationFrame(() => view.frame(0, 0)),
  }
}
