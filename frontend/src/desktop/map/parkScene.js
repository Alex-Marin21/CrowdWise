import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createRain } from '../../map/rain3d.js'
import { FOV, GROUND_Y, HOME, LEVELS, PEOPLE_PER_DOT, placeCamera, toMap, toWorld } from './space.js'

// The park for the Command Center: the 3D model and the daylight of the phone app,
// one dot for every 10 people, and moving arrows where the Decision Engine sends them.
const SKY = { dry: new THREE.Color('#d6eaf5'), rain: new THREE.Color('#a9b8c6') }
const WIDE = 1.8 // width / height that shows both gates
const LIMITS = { x: [700, 1850], y: [200, 950] }
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,.42)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

// Flat band along a line; `along` = distance from the start, for the moving arrows.
function band(line, width) {
  const points = line.map((p) => toWorld(p, GROUND_Y + 0.25))
  const position = []
  const along = []
  const across = []
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const length = a.distanceTo(b)
    if (length < 0.01) continue
    const side = new THREE.Vector3(a.z - b.z, 0, b.x - a.x).normalize().multiplyScalar(width / 2)
    const corner = (p, s, d) => {
      position.push(p.x + side.x * s, p.y, p.z + side.z * s)
      along.push(d)
      across.push(s)
    }
    corner(a, 1, walked); corner(a, -1, walked); corner(b, 1, walked + length)
    corner(b, 1, walked + length); corner(a, -1, walked); corner(b, -1, walked + length)
    walked += length
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
  g.setAttribute('across', new THREE.Float32BufferAttribute(across, 1))
  return { geometry: g, length: walked }
}

function createCrowd(spots, ids) {
  const total = ids.reduce((n, id) => n + spots[id].length / 2, 0)
  const position = new Float32Array(total * 3)
  const zone = new Float32Array(total)
  const rank = new Float32Array(total)
  const seed = new Float32Array(total)
  let i = 0
  ids.forEach((id, z) => {
    const s = spots[id]
    for (let k = 0; k < s.length; k += 2, i++) {
      toWorld([s[k], s[k + 1]], GROUND_Y + 0.2).toArray(position, i * 3)
      zone[i] = z
      rank[i] = k / 2
      seed[i] = Math.random()
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('zone', new THREE.BufferAttribute(zone, 1))
  g.setAttribute('rank', new THREE.BufferAttribute(rank, 1))
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
  const uniforms = {
    time: { value: 0 },
    scale: { value: 1 },
    dots: { value: new Float32Array(ids.length) },
    tint: { value: ids.map(() => new THREE.Color(LEVELS.low)) },
    dim: { value: new Float32Array(ids.length).fill(1) },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float time, scale;
      uniform float dots[${ids.length}];
      uniform float dim[${ids.length}];
      uniform vec3 tint[${ids.length}];
      attribute float zone, rank, seed;
      varying vec3 color;
      varying float alpha;
      void main() {
        int z = int(zone + 0.5);
        float here = clamp((dots[z] - rank) / 12.0, 0.0, 1.0);
        vec3 p = position;
        float t = time * (0.5 + seed) + seed * 40.0;
        p.x += sin(t) * 0.16;
        p.z += cos(t * 0.8) * 0.16;
        p.y += abs(sin(t * 2.6)) * 0.1;
        color = mix(tint[z] * 0.85, mix(tint[z], vec3(1.0), 0.12), fract(seed * 7.0));
        alpha = here * dim[z];
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = here <= 0.0 ? 0.0 : clamp(scale * 0.92 / -view.z, 4.5, 26.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 color;
      varying float alpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        vec3 rim = mix(color, vec3(1.0), smoothstep(0.58, 0.72, d)); // white edge: green people stay visible on grass
        gl_FragColor = vec4(rim, alpha * smoothstep(1.0, 0.85, d));
        #include <colorspace_fragment>
      }`,
  })
  const points = new THREE.Points(g, material)
  points.frustumCulled = false
  return { points, uniforms, goal: new Float32Array(ids.length), tintGoal: ids.map(() => new THREE.Color(LEVELS.low)), dimGoal: new Float32Array(ids.length).fill(1) }
}

const flowMaterial = (length, strength) => new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, length: { value: length }, strength: { value: strength } },
  transparent: true,
  depthWrite: false,
  depthTest: false,
  side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute float along, across;
    varying float a, c;
    void main() { a = along; c = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float time, length, strength;
    varying float a, c;
    void main() {
      float chevron = fract((a + abs(c) * 1.1 - time * 4.0) / 3.2);
      float arrow = smoothstep(0.0, 0.08, chevron) * smoothstep(0.5, 0.4, chevron);
      float edge = smoothstep(1.0, 0.75, abs(c));
      float ends = smoothstep(0.0, 2.5, a) * smoothstep(0.0, 1.2, length - a);
      vec3 color = mix(vec3(0.2, 0.03, 0.9), vec3(1.0), arrow);
      gl_FragColor = vec4(color, edge * ends * (0.75 + 0.25 * arrow) * strength);
      #include <colorspace_fragment>
    }`,
})

/** Throws when the browser cannot draw 3D (WebGL off): CrowdMap.jsx then uses parkPicture.js. */
export async function createParkScene(canvas, zones, spots) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = SKY.dry.clone()
  scene.fog = new THREE.Fog('#d6eaf5', 140, 330)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 700)
  const controls = new MapControls(camera, canvas)
  Object.assign(controls, { enableDamping: !still, dampingFactor: 0.08, minDistance: 22, maxDistance: 150, maxPolarAngle: 1.3, zoomToCursor: true })

  const skyLight = new THREE.HemisphereLight('#ffffff', '#d9cdbb', 1.75)
  scene.add(skyLight)
  const sun = new THREE.DirectionalLight('#fff4e0', 1.9)
  sun.position.set(70, 80, -50) // from the north east: the stages that face the camera are lit
  sun.target.position.set(32, 0, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 65, bottom: -65, near: 1, far: 240 })
  sun.shadow.normalBias = 0.05
  scene.add(sun, sun.target)

  const { scene: model } = await new GLTFLoader().loadAsync('/nibiru_map.glb')
  const solid = []
  model.traverse((o) => {
    if (!o.isMesh) return
    solid.push(o)
    o.castShadow = o.receiveShadow = true
  })
  scene.add(model)
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const soft = glowTexture()
  const ids = zones.map((z) => z.id)
  const heat = zones.map((z) => {
    const size = 8 + Math.sqrt(z.capacity) / 4.4
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: soft, color: LEVELS.low, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    )
    const s = spots?.[z.id]
    const n = s ? Math.min(400, s.length) : 0
    let [x, y] = [0, 0]
    for (let i = 0; i < n; i += 2) { x += s[i]; y += s[i + 1] }
    m.position.copy(toWorld(n ? [x / (n / 2), y / (n / 2)] : [z.x, z.y], GROUND_Y + 0.12))
    scene.add(m)
    return m
  })
  const crowd = spots && createCrowd(spots, ids)
  if (crowd) scene.add(crowd.points)

  // a column of light over the zone that is selected
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 26, 40, 1, true).translate(0, 13, 0),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(LEVELS.high) }, strength: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying float h; void main() { h = position.y / 26.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 color; uniform float strength; varying float h; void main() { gl_FragColor = vec4(color, strength * 0.34 * pow(1.0 - h, 2.2)); }',
    }),
  )
  scene.add(beam)

  const flows = new THREE.Group()
  scene.add(flows)
  const clearFlows = () => {
    for (const f of [...flows.children]) {
      f.geometry.dispose()
      f.material.dispose()
      flows.remove(f)
    }
  }

  const rain = createRain(false)
  scene.add(rain.group)
  let wet = 0
  let wetGoal = 0

  const size = { w: 0, h: 0 }
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h || (w === size.w && h === size.h)) return
    Object.assign(size, { w, h })
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // narrow panels: a wider view, so the whole park still fits
    const half = Math.tan((FOV / 2) * (Math.PI / 180)) * Math.max(1, WIDE / camera.aspect)
    camera.fov = (Math.atan(half) * 360) / Math.PI
    camera.updateProjectionMatrix()
    if (crowd) crowd.uniforms.scale.value = (h * renderer.getPixelRatio()) / 2 / half
  }

  let trip = null // camera on its way to another view
  const poseNow = () => {
    const v = camera.position.clone().sub(controls.target)
    return { at: toMap(controls.target), distance: v.length(), tilt: (Math.acos(v.y / v.length()) * 180) / Math.PI, turn: (Math.atan2(-v.x, v.z) * 180) / Math.PI }
  }
  const setPose = (pose) => controls.target.copy(placeCamera(camera, pose))
  setPose(HOME)
  const stop = () => { trip = null }
  controls.addEventListener('start', stop)
  controls.addEventListener('change', () => {
    const t = controls.target
    const [x, y] = toMap(t)
    const kept = toWorld([THREE.MathUtils.clamp(x, ...LIMITS.x), THREE.MathUtils.clamp(y, ...LIMITS.y)])
    camera.position.add(kept).sub(t)
    t.copy(kept)
  })

  return {
    movable: true,
    renderer, scene, camera, solid, heat, // only for bake.js

    /** states: { id: { count, density, level } }; focus = zone ids to keep bright, or null */
    setZones(states, focus) {
      zones.forEach((z, i) => {
        const s = states[z.id]
        if (!s) return
        const faded = focus && !focus.includes(z.id)
        heat[i].material.color.set(LEVELS[s.level])
        heat[i].material.opacity = Math.min(s.density, 1.15) * (s.level === 'low' ? 0.3 : 0.55) * (faded ? 0.55 : 1)
        if (!crowd) return
        crowd.goal[i] = s.count / PEOPLE_PER_DOT
        crowd.tintGoal[i].set(LEVELS[s.level])
        crowd.dimGoal[i] = faded ? 0.5 : 1
      })
    },

    /** lines: [[[x, y], ...], ...] */
    setFlows(lines) {
      clearFlows()
      const many = lines.length > 6 // evacuation: the whole park walks
      for (const line of lines) {
        const { geometry, length } = band(line, many ? 1.3 : 2.3)
        const mesh = new THREE.Mesh(geometry, flowMaterial(length, many ? 0.75 : 1))
        mesh.renderOrder = 5
        flows.add(mesh)
      }
    },

    setBeam(zone, level) {
      beam.userData.goal = zone ? 1 : 0
      if (!zone) return
      beam.position.copy(heat[ids.indexOf(zone.id)].position)
      beam.material.uniforms.color.value.set(LEVELS[level] ?? '#7b2cf5')
    },

    setRain(raining) { wetGoal = raining ? 1 : 0 },

    flyTo(pose, now = still) {
      if (now) return setPose(pose)
      trip = { from: poseNow(), to: pose, k: 0 }
    },

    zoom(factor) {
      const p = poseNow()
      this.flyTo({ ...p, distance: THREE.MathUtils.clamp(p.distance * factor, 22, 150) })
    },

    /** map point -> px on the canvas, null behind the camera */
    project(point, height = 0) {
      const v = toWorld(point, height).project(camera)
      return v.z > 1 ? null : [((v.x + 1) / 2) * size.w, ((1 - v.y) / 2) * size.h]
    },

    frame(seconds, dt) {
      resize()
      if (!size.w) return
      if (trip) {
        trip.k = Math.min(1, trip.k + dt / 1.1)
        const k = trip.k < 0.5 ? 4 * trip.k ** 3 : 1 - (2 - 2 * trip.k) ** 3 / 2
        const mix = (a, b) => a + (b - a) * k
        const { from, to } = trip
        const turn = ((((to.turn - from.turn + 180) % 360) + 360) % 360) - 180
        setPose({ at: [mix(from.at[0], to.at[0]), mix(from.at[1], to.at[1])], distance: mix(from.distance, to.distance), tilt: mix(from.tilt, to.tilt), turn: from.turn + turn * k })
        if (trip.k === 1) trip = null
      } else controls.update()
      const near = 1 - Math.exp(-dt * 2.2)
      if (crowd) {
        const { dots, tint, dim, time } = crowd.uniforms
        if (!still) time.value = seconds
        for (let i = 0; i < ids.length; i++) {
          dots.value[i] += (crowd.goal[i] - dots.value[i]) * near
          dim.value[i] += (crowd.dimGoal[i] - dim.value[i]) * near * 2
          tint.value[i].lerp(crowd.tintGoal[i], near)
        }
      }
      if (!still) {
        for (const f of flows.children) f.material.uniforms.time.value = seconds
      }
      const b = beam.material.uniforms.strength
      b.value += ((beam.userData.goal ?? 0) - b.value) * near
      wet += (wetGoal - wet) * near
      scene.background.lerpColors(SKY.dry, SKY.rain, wet)
      scene.fog.color.copy(scene.background)
      skyLight.intensity = 1.75 - 0.25 * wet
      sun.intensity = 1.9 - 1.35 * wet
      rain.update(seconds, controls.target, still ? 0 : wet * 0.45)
      renderer.render(scene, camera)
    },

    dispose() {
      clearFlows()
      rain.dispose()
      soft.dispose()
      controls.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
