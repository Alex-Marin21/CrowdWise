import { useEffect, useRef } from 'react'
import { walkerY } from './layout.js'
import { pointAt, startWalk, stepWalk } from './paths.js'

// The 3D map seen while navigating. "Take me there": the flat map fades into the same view in 3D,
// then the camera comes down behind "You" and turns with you. "Stop": it goes back up to the flat map.
const MODEL_URL = import.meta.env.BASE_URL + 'nibiru_map.glb.js'
const BEHIND = { distance: 27, tilt: 61 } // 10 map px = 1 unit; degrees from straight down
const FLY_SECONDS = 1.6
const FADE_SECONDS = 0.35
const NAMES_WITHIN = 48 // units from the camera: far names would pile up at the horizon

const smooth = (k) => k * k * (3 - 2 * k)

function place(el, spot) {
  if (!el) return
  el.style.display = spot ? '' : 'none'
  if (spot) el.style.transform = `translate(${spot.x}px, ${spot.y}px)`
}

/**
 * Always mounted: loads in the background and draws nothing until there is a `line`.
 *  map, mapHeight – the Leaflet map underneath (start and end of the flight) and the height of its image
 *  line           – [[x, y], ...] route on the map image, null = not navigating
 *  following      – true: camera behind "You"; false: the user looks around, "You" keep walking
 *  heat           – [{ x, y, radius, color, alpha }] crowded zones
 *  labels         – [{ id, x, y, always, node }] names and pins over the map
 *  raining        – rain, grey sky and wet ground
 *  walk           – ref with the progress of the walk, shared with NavCamera
 *  attempt        – 0, then +1 after every failure (MapView gives a new `key`): waits longer, then draws lighter
 *  onReady        – 3D can be used
 *  onFail(reason) – 'webgl' | 'model' | 'code' (not downloaded) | 'stopped' (phones do this in the background)
 *  onGrab         – the user moved the map
 */
export default function NavScene({ map, mapHeight, line, following, heat, labels, raining, routeColor, walk, youLabel, attempt, onReady, onFail, onGrab }) {
  const box = useRef(null)
  const canvasBox = useRef(null)
  const puck = useRef(null)
  const names = useRef({}) // label id -> element
  const flight = useRef(null)
  const live = useRef(null) // latest props for the animation loop
  useEffect(() => {
    live.current = { labels, raining, onReady, onFail, onGrab }
  })

  useEffect(() => {
    let alive = true
    let scene, mixPose, frame
    // a fresh canvas each time: one whose WebGL was released cannot be used again
    const canvas = document.createElement('canvas')
    canvasBox.current.append(canvas)

    const flat = () => {
      const c = map.getCenter()
      return scene.flatPose([c.lng, mapHeight - c.lat], map.getZoom())
    }
    const behind = () => {
      const { line: l, walked, heading } = walk.current
      const { h } = scene.size
      // "You" stay between the top banner and the bottom sheet, like in NavCamera
      return { ...BEHIND, at: pointAt(l, walked), turn: heading, shift: walkerY(h) - h / 2 }
    }

    // off -> in (flies from the flat map) -> follow <-> free (user looks around) -> out -> off
    let phase = 'off'
    let from
    let flown = 0 // 0..1 of the flight
    let opacity = 0
    let last

    const fly = (next) => {
      from = opacity === 0 ? flat() : scene.getPose()
      flown = 0
      phase = next
    }

    const draw = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      const hidden = opacity === 0
      if (phase === 'out') {
        flown = Math.min(1, flown + dt / FLY_SECONDS)
        scene.setPose(mixPose(from, flat(), smooth(flown)))
        if (flown === 1) opacity = Math.max(0, opacity - dt / FADE_SECONDS)
        if (opacity === 0) phase = 'off'
      } else {
        opacity = Math.min(1, opacity + dt / FADE_SECONDS)
        if (phase === 'in' && opacity === 1) {
          flown = Math.min(1, flown + dt / FLY_SECONDS)
          if (flown === 1) phase = 'follow'
        }
        stepWalk(walk.current, dt, phase !== 'in')
        if (phase === 'in') scene.setPose(mixPose(from, behind(), smooth(flown)))
        if (phase === 'follow') scene.setPose(behind())
      }
      scene.setRain(live.current.raining, now / 1000, dt, hidden)
      scene.render()

      box.current.style.opacity = opacity
      box.current.style.visibility = opacity ? 'visible' : 'hidden'
      box.current.classList.toggle('behind-you', phase === 'follow')
      const shown = phase !== 'out'
      place(puck.current, shown && scene.toScreen(pointAt(walk.current.line, walk.current.walked)))
      for (const l of live.current.labels) {
        const spot = shown && scene.toScreen([l.x, l.y], 1)
        place(names.current[l.id], spot && (l.always || spot.distance < NAMES_WITHIN) ? spot : null)
      }
      frame = phase === 'off' ? null : requestAnimationFrame(draw)
    }

    const fail = (e) => {
      if (!alive) return
      alive = false
      console.warn('No 3D map, navigation uses the flat one:', e.message)
      live.current.onFail(e.reason ?? 'code')
    }

    const wait = setTimeout(load, Math.min(attempt, 2) * 1500)
    function load() {
      import('./scene3d.js')
        .then((m) => {
          mixPose = m.mixPose
          return m.createScene(canvas, MODEL_URL, attempt > 1)
        })
        .then((created) => {
          if (!alive) return created.dispose()
          scene = created
          canvas.addEventListener('webglcontextlost', () => fail(Object.assign(new Error('WebGL stopped'), { reason: 'stopped' })))
          // first drawing now, while hidden, so navigation starts without a pause
          scene.resize()
          scene.setPose(flat())
          scene.render()
          scene.controls.addEventListener('change', () => {
            if (phase !== 'in' && phase !== 'follow') return
            phase = 'free'
            live.current.onGrab()
          })
          flight.current = {
            scene,
            start(newLine) {
              map.stop() // the flat map may still be flying to the route preview
              if (walk.current?.line !== newLine) walk.current = startWalk(newLine)
              scene.controls.enabled = true
              fly('in')
              if (frame) return
              last = performance.now()
              frame = requestAnimationFrame(draw)
            },
            stop() {
              scene.controls.enabled = false
              if (phase !== 'off') fly('out')
            },
            recenter() {
              if (phase === 'free') fly('in')
            },
          }
          live.current.onReady()
        })
        .catch(fail)
    }

    return () => {
      alive = false
      clearTimeout(wait)
      cancelAnimationFrame(frame)
      flight.current = null
      scene?.dispose()
      canvas.remove()
    }
  }, [map, mapHeight, walk, attempt])

  useEffect(() => {
    if (!line) return
    const f = flight.current
    f.scene.setRoute(line, routeColor)
    f.start(line)
    return () => {
      f.scene.setRoute(null)
      f.stop()
    }
  }, [line, routeColor])

  useEffect(() => {
    if (line) flight.current.scene.setHeat(heat)
  }, [line, heat])

  useEffect(() => {
    if (line && following) flight.current.recenter()
  }, [line, following])

  return (
    <div ref={box} className="nav-scene">
      <div ref={canvasBox} className="absolute inset-0" />
      {labels.map((l) => (
        <div key={l.id} ref={(el) => { names.current[l.id] = el }} className="spot">
          {l.node}
        </div>
      ))}
      <div ref={puck} className="nav-puck">
        <div className="beam" />
        <div className="me-pin">
          <div className="planet" />
          <div className="lbl">{youLabel}</div>
        </div>
      </div>
    </div>
  )
}
