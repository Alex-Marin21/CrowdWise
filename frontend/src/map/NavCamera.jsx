import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import { headingAt, lineLength, pointAt } from './paths.js'

// Walking camera, like Google Maps: "You" stay fixed on screen, the map tilts away
// and turns so that the walking direction always points up.
// Leaflet cannot rotate, so it keeps a fixed view and the whole map element is moved
// with one CSS transform per frame (smooth: no Leaflet redraw while walking).
const NAV_ZOOM = 1
const TILT = 45 // degrees
const WALK_SPEED = 24 // map px per second = walking x10, like the replay clock
const ENTER_SECONDS = 0.9
const TURN_SECONDS = 0.3 // how fast the camera catches up with a turn
const LEAVE_MS = 450 // same as .nav-out in map.css

const mix = (a, b, k) => a + (b - a) * k
const shortAngle = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180

/**
 * No GPS in the demo, so the walk along `line` is simulated.
 *  line       – [[x, y], ...] route on the map image (keep the same array during one navigation)
 *  following  – true: camera behind "You"; false: flat map the user can drag, "You" keep walking
 *  meMarker   – ref to the Leaflet marker of "You" (seen when not following)
 *  puck       – ref to the on-screen "You" (seen when following)
 */
export default function NavCamera({ line, following, toLatLng, meMarker, puck }) {
  const map = useMap()
  const walk = useRef({ line: null, walked: 0, heading: 0 })

  useEffect(() => {
    if (walk.current.line !== line) walk.current = { line, walked: 0, heading: headingAt(line, 0) }
    const w = walk.current
    const el = map.getContainer()
    const total = lineLength(line)

    // exact position on screen (latLngToContainerPoint rounds to whole pixels, which shakes)
    const onScreen = () =>
      map.layerPointToContainerPoint(map.project(toLatLng(pointAt(line, w.walked))).subtract(map.getPixelOrigin()))
    // where "You" stay: between the top banner and the bottom sheet
    const anchor = () => ({ x: el.clientWidth / 2, y: Math.max(el.clientHeight - 350, el.clientHeight * 0.42) })
    const setCamera = (at, tilt, turn, scale, pivot) => {
      el.style.transform =
        `translate(${at.x}px, ${at.y}px) rotateX(${tilt}deg) rotate(${-turn}deg) scale(${scale}) translate(${-pivot.x}px, ${-pivot.y}px)`
      el.style.setProperty('--heading', `${turn}deg`)
      el.style.setProperty('--stretch', 1 / Math.cos((tilt * Math.PI) / 180)) // undo the tilt for pins and names
    }

    let from // what was on screen before the camera moved in
    let entered = 0 // 0 = flat map, 1 = behind "You"
    if (following) {
      map.stop()
      from = { ...onScreen(), scale: 2 ** (map.getZoom() - NAV_ZOOM) }
      const xs = line.map((p) => p[0])
      const ys = line.map((p) => p[1])
      const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
      map.setView(toLatLng(middle), NAV_ZOOM, { animate: false })
      el.classList.remove('nav-out')
      el.classList.add('nav-3d')
    }

    let last = performance.now()
    let frame
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      if (following) entered = Math.min(1, entered + dt / ENTER_SECONDS)
      if (!following || entered === 1) w.walked = Math.min(total, w.walked + WALK_SPEED * dt)
      w.heading += shortAngle(headingAt(line, w.walked) - w.heading) * (1 - Math.exp(-dt / TURN_SECONDS))
      meMarker.current?.setLatLng(toLatLng(pointAt(line, w.walked)))

      if (following) {
        const k = entered * entered * (3 - 2 * entered)
        const to = anchor()
        const at = { x: mix(from.x, to.x, k), y: mix(from.y, to.y, k) }
        setCamera(at, TILT * k, shortAngle(w.heading) * k, mix(from.scale, 1, k), onScreen())
        if (puck.current) puck.current.style.transform = `translate(${at.x}px, ${at.y}px)`
        // the letters are part of the big map drawing: redraw them only after a turn, not on every frame
        const turning = Math.abs(shortAngle(headingAt(line, w.walked) - w.heading)) > 2
        if (entered === 1 && !turning) el.style.setProperty('--letters', `${Math.round(shortAngle(w.heading) / 5) * 5}deg`)
      }
      frame = requestAnimationFrame(tick)
    }
    tick(last)

    return () => {
      cancelAnimationFrame(frame)
      if (!following) return
      // back to the flat map, with "You" in the same place on screen
      const at = anchor()
      const p = onScreen()
      map.panBy([p.x - at.x, p.y - at.y], { animate: false })
      setCamera(at, TILT * entered, shortAngle(w.heading) * entered, 1, at)
      void el.offsetWidth // apply the line above before the transition starts
      el.classList.add('nav-out')
      setCamera(at, 0, 0, 1, at)
      el.style.removeProperty('--letters')
      setTimeout(() => {
        if (!el.classList.contains('nav-out')) return // a new navigation has started
        el.classList.remove('nav-out', 'nav-3d')
        el.style.transform = ''
      }, LEAVE_MS)
    }
  }, [map, line, following, toLatLng, meMarker, puck])

  // navigation closed: "You" go back to where the app thinks you are
  useEffect(() => {
    const marker = meMarker.current
    const home = marker?.getLatLng()
    return () => {
      if (home) marker.setLatLng(home)
    }
  }, [meMarker])

  return null
}
