import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shortAngle } from './paths.js'
import { createRain } from './rain3d.js'

// The 3D festival (public/nibiru_map.glb, made by nibiru/model3d/build_map.py): drawing only, no React.
// Loaded on demand by NavScene.jsx. 10 map px = 1 unit, the middle of the official map is the origin.
const MIDDLE = [960, 504]
const FOV = 45
const HEAT_Y = 0.25 // just above the pavement
const ROUTE_Y = 0.27
const RAD = Math.PI / 180
const SKY = { dry: new THREE.Color('#cfe9fa'), rain: new THREE.Color('#8b9fb3') }
const RAIN_SECONDS = 1.2 // how fast the weather changes
const LOOK_AROUND = { x: [300, 1900], y: [0, 1008] } // the user cannot drag the 3D map further than this

const toWorld = ([x, y], height = 0) => new THREE.Vector3((x - MIDDLE[0]) / 10, height, (y - MIDDLE[1]) / 10)

// A camera pose: looks at map point `at` from `distance` units, tilted (0 = straight down) and turned
// (0 = north up, 90 = east up). `shift` = px on screen between the middle of the canvas and `at`.
const mix = (a, b, k) => a + (b - a) * k
export const mixPose = (a, b, k) => ({
  at: [mix(a.at[0], b.at[0], k), mix(a.at[1], b.at[1], k)],
  distance: a.distance * (b.distance / a.distance) ** k,
  tilt: mix(a.tilt, b.tilt, k),
  turn: a.turn + shortAngle(b.turn - a.turn) * k,
  shift: mix(a.shift, b.shift, k),
})

// Flat ribbon with round corners, `width` in map px.
function ribbon(line, width, y) {
  const r = width / 20
  const points = line.map((p) => toWorld(p))
  const shape = []
  const triangle = (...abc) => abc.forEach((v) => shape.push(v.x, y, v.z))
  points.forEach((p, i) => {
    for (let k = 0; k < 16; k++) {
      const rim = (j) => new THREE.Vector3(p.x + r * Math.cos((j * Math.PI) / 8), 0, p.z + r * Math.sin((j * Math.PI) / 8))
      triangle(p, rim(k + 1), rim(k))
    }
    if (!i) return
    const q = points[i - 1]
    const side = new THREE.Vector3(q.z - p.z, 0, p.x - q.x).normalize().multiplyScalar(r)
    const [a, b, c, d] = [q.clone().add(side), q.clone().sub(side), p.clone().sub(side), p.clone().add(side)]
    triangle(a, d, c)
    triangle(a, c, b)
  })
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(shape, 3))
}

function heatTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.6, 'rgba(255,255,255,.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

const because = (reason, cause) => Object.assign(new Error(`${reason}: ${cause?.message ?? ''}`), { reason })

/**
 * light = fewer pixels and no shadows, for phones that ran out of memory.
 * Throws an error with `reason`: 'webgl' (the browser cannot draw 3D) or 'model' (download failed).
 */
export async function createScene(canvas, modelUrl, light = false) {
  const phone = window.matchMedia('(pointer: coarse)').matches
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !light })
  } catch (e) {
    throw because('webgl', e)
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, light ? 1.25 : 2))
  renderer.shadowMap.enabled = !light
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = SKY.dry.clone()
  scene.fog = new THREE.Fog('#cfe9fa')
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900)
  const controls = new MapControls(camera, canvas)
  Object.assign(controls, { enableDamping: false, minDistance: 6, maxDistance: 160, maxPolarAngle: 80 * RAD, screenSpacePanning: false })

  const skyLight = new THREE.HemisphereLight('#ffffff', '#d9cdbb')
  scene.add(skyLight)
  const sun = new THREE.DirectionalLight('#fff4e0')
  sun.position.set(-20, 90, 60)
  sun.target.position.set(32, 0, 6)
  sun.castShadow = !light
  const detail = phone ? 2048 : 4096
  sun.shadow.mapSize.set(detail, detail)
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 60, bottom: -60, near: 1, far: 220 })
  sun.shadow.normalBias = 0.05
  scene.add(sun, sun.target)

  const painted = new Set() // materials that get darker when wet
  try {
    const { scene: model } = window.__GLB_B64
      ? await new GLTFLoader().parseAsync(Uint8Array.from(atob(window.__GLB_B64), (c) => c.charCodeAt(0)).buffer, '')
      : modelUrl.endsWith('.js')
      ? await import(/* @vite-ignore */ new URL(modelUrl, document.baseURI).href).then(({ default: b64 }) => {
          const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
          return new GLTFLoader().parseAsync(bin.buffer, '')
        })
      : await new GLTFLoader().loadAsync(modelUrl)
    model.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      if (o.material.name === 'paint') painted.add(o.material)
    })
    scene.add(model)
  } catch (e) {
    controls.dispose()
    renderer.dispose()
    throw because('model', e)
  }
  // nothing in the model moves: one drawing of the shadows is enough
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const rain = createRain(light)
  scene.add(rain.group)
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let wet = 0 // 0 = sunny, 1 = raining
  const setWeather = () => {
    scene.background.lerpColors(SKY.dry, SKY.rain, wet)
    scene.fog.color.copy(scene.background)
    skyLight.intensity = 1.75 - 0.25 * wet
    sun.intensity = 1.9 - 1.35 * wet
    for (const m of painted) m.color.setRGB(1 - 0.2 * wet, 1 - 0.16 * wet, 1 - 0.1 * wet)
  }
  setWeather()

  const heat = new THREE.Group()
  const route = new THREE.Group()
  scene.add(heat, route)
  const softCircle = heatTexture()
  const clear = (group) => {
    for (const o of [...group.children]) {
      o.geometry.dispose()
      o.material.dispose()
      group.remove(o)
    }
  }

  let pose // where the camera is now
  controls.addEventListener('change', () => {
    // moved by the user
    const t = controls.target
    const kept = toWorld([
      THREE.MathUtils.clamp(t.x * 10 + MIDDLE[0], ...LOOK_AROUND.x),
      THREE.MathUtils.clamp(t.z * 10 + MIDDLE[1], ...LOOK_AROUND.y),
    ])
    camera.position.add(kept).sub(t)
    t.copy(kept)
    const v = camera.position.clone().sub(t)
    pose = {
      at: [t.x * 10 + MIDDLE[0], t.z * 10 + MIDDLE[1]],
      distance: v.length(),
      tilt: Math.acos(v.y / v.length()) / RAD,
      turn: Math.atan2(-v.x, v.z) / RAD,
      shift: pose.shift,
    }
  })

  const size = { w: 0, h: 0 }
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h || (w === size.w && h === size.h)) return
    Object.assign(size, { w, h })
    renderer.setSize(w, h, false)
    camera.aspect = w / h
  }

  return {
    controls,
    size,

    /** blobs: [{ x, y, radius (map px), color, alpha }] */
    setHeat(blobs) {
      clear(heat)
      for (const b of blobs) {
        const blob = new THREE.Mesh(
          new THREE.PlaneGeometry(b.radius / 5, b.radius / 5).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ map: softCircle, color: b.color, opacity: b.alpha, transparent: true, depthWrite: false }),
        )
        blob.position.copy(toWorld([b.x, b.y], HEAT_Y))
        heat.add(blob)
      }
    },

    /** line: [[x, y], ...] or null. Also drawn faintly through buildings, so you never lose it. */
    setRoute(line, color) {
      clear(route)
      if (!line) return
      const layer = (width, y, paint, order, extra) => {
        const mesh = new THREE.Mesh(ribbon(line, width, y), new THREE.MeshBasicMaterial({ color: paint, side: THREE.DoubleSide, ...extra }))
        mesh.renderOrder = order
        route.add(mesh)
      }
      layer(13, ROUTE_Y, '#ffffff', 1)
      layer(8, ROUTE_Y + 0.03, color, 2)
      layer(8, ROUTE_Y, color, 3, { transparent: true, opacity: 0.3, depthTest: false, depthWrite: false })
    },

    /** The straight-down pose that shows exactly what the flat map shows. */
    flatPose(center, zoom) {
      return { at: center, distance: size.h / 2 ** zoom / 10 / 2 / Math.tan((FOV / 2) * RAD), tilt: 0, turn: 0, shift: 0 }
    },

    setPose(next) {
      pose = next
      const { at, distance, tilt, turn } = next
      const ahead = new THREE.Vector3(Math.sin(turn * RAD), 0, -Math.cos(turn * RAD))
      controls.target.copy(toWorld(at))
      camera.position.copy(controls.target).addScaledVector(ahead, -distance * Math.sin(tilt * RAD))
      camera.position.y += distance * Math.cos(tilt * RAD)
      camera.up.copy(ahead) // also right when looking straight down
      camera.lookAt(controls.target)
      camera.up.set(0, 1, 0)
    },

    getPose: () => pose,

    /** Map point → px on the canvas; null when it is behind the camera. */
    toScreen(point, height = 0) {
      const v = toWorld(point, height)
      const distance = v.distanceTo(camera.position)
      v.project(camera)
      return v.z > 1 ? null : { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h, distance }
    },

    /** Call on every frame. `now` = jump to the new weather instead of changing slowly. */
    setRain(raining, seconds, dt, now = false) {
      const goal = raining ? 1 : 0
      const before = wet
      wet = now ? goal : wet + Math.sign(goal - wet) * Math.min(Math.abs(goal - wet), dt / RAIN_SECONDS)
      if (wet !== before) setWeather()
      rain.update(seconds, controls.target, still ? 0 : wet)
    },

    render() {
      resize()
      if (!size.w) return
      camera.setViewOffset(size.w, size.h, 0, -pose.shift, size.w, size.h)
      camera.updateMatrixWorld()
      scene.fog.near = (90 - 70 * wet) + pose.distance
      scene.fog.far = (330 - 160 * wet) + pose.distance * 2
      renderer.render(scene, camera)
    },

    resize,

    dispose() {
      clear(heat)
      clear(route)
      rain.dispose()
      softCircle.dispose()
      controls.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
