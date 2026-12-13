import { useEffect, useMemo, useRef, useState } from 'react'
import { LoaderCircle, LocateFixed, RotateCw } from 'lucide-react'
import L from 'leaflet'
import { ImageOverlay, MapContainer, Marker, Polyline, SVGOverlay, useMap } from 'react-leaflet'
import BaseMap, { CANVAS, LETTER_SPOTS } from './BaseMap.jsx'
import NavCamera from './NavCamera.jsx'
import NavScene from './NavScene.jsx'
import EvacuationLayer from './EvacuationLayer.jsx'
import Rain from './Rain.jsx'
import MapLegend from './MapLegend.jsx'
import PlacesList from './PlacesList.jsx'
import { standCodes } from './standCodes.js'
import { SIDE_PATHS, aroundFountains, endAtStand, walkLine } from './paths.js'
import { freeCenter, uiInsets } from './layout.js'
import './map.css'
import { Navigation, X } from 'lucide-react'

// Official map image is 1920 x 1008 px (contract section 4)
const W = 1920
const H = 1008
const bounds = [[0, 0], [H, W]]
const toLatLng = ([x, y]) => [H - y, x]
const FESTIVAL_CENTER = [1280, 560]

// Figma v2: only crowded zones get a soft blob; quiet zones stay clean.
const GRADIENTS = {
  low: ['#22c55e', 0],
  medium: ['#f59e0b', 0.22],
  high: ['#ef4444', 0.5],
}
const ROUTE_COLOR = '#d6158c' // NIBIRU pink
const EVAC_COLOR = '#16a34a' // evacuation: your way out (same green as EvacuationLayer)
const USE_OFFICIAL_MAP = false // true = official NIBIRU image, false = our drawn map (BaseMap.jsx)
const NAMED_PINS = 6 // stand names shown only for the fastest ones (+ selected), like the design
const MAX_FLOWS = 30 // biggest ones, so the map stays readable
const TRIES_3D = 4 // then navigation stays on the flat map
const START_ZOOM = 0 // zoom when the app opens
const GROUP_BELOW = -0.25 // zoomed out more than this → one pin per zone instead of every stand

// you can drag the map over the whole drawn Costinesti
const MAX_BOUNDS = [
  [H - CANVAS.y1, CANVAS.x0],
  [H - CANVAS.y0, CANVAS.x1],
]

function heatRadius(zone, density) {
  return (30 + Math.sqrt(zone.capacity) * 0.9) * (0.6 + Math.min(density, 1.3) * 0.5)
}

function pinIcon(html) {
  return L.divIcon({ className: 'pin', html, iconSize: [0, 0] })
}

// Not navigating → center on "You". While navigating, NavCamera moves the map.
// Not navigating → put "You" in the middle of the free part of the screen
// (above the sheet in portrait, right of the panel in landscape). Again after a rotation.
function CenterOnYou({ home, navigating, previewing }) {
  const map = useMap()
  useEffect(() => {
    if (navigating) return
    const center = (animate) => {
      const el = map.getContainer()
      const [x, y] = home ? [home.x, home.y] : FESTIVAL_CENTER
      const zoom = animate ? START_ZOOM : map.getZoom()
      const free = freeCenter(el)
      const offset = L.point(el.clientWidth / 2 - free.x, el.clientHeight / 2 - free.y)
      const target = map.unproject(map.project(toLatLng([x, y]), zoom).add(offset), zoom)
      if (animate) map.flyTo(target, zoom, { duration: 0.6 })
      else map.setView(target, zoom, { animate: false })
    }
    center(true)
    // rotation / window resize: re-center (unless a route preview is on screen: it re-fits itself)
    const onResize = () => !previewing.current && center(false)
    map.on('resize', onResize)
    return () => map.off('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigating])
  return null
}

// Route preview (before "Take me"): move the map so the whole route is visible
// in the free part of the screen. Again when the screen size changes (rotation).
function FitPreview({ line, top }) {
  const map = useMap()
  const key = line ? JSON.stringify(line) : null
  useEffect(() => {
    if (!line || line.length < 2) return
    // a high sheet needs the map pushed up past its edge (the edge is under the sheet)
    if (top) map.setMaxBounds(null)
    const fit = (animate) => {
      const i = uiInsets()
      const opts = { paddingTopLeft: [i.left, top ?? i.top], paddingBottomRight: [i.right, i.bottom], maxZoom: 0.75 }
      if (animate) map.flyToBounds(L.latLngBounds(line), { ...opts, duration: 0.6 })
      else map.fitBounds(L.latLngBounds(line), { ...opts, animate: false })
    }
    fit(true)
    const onResize = () => fit(false)
    map.on('resize', onResize)
    return () => {
      map.off('resize', onResize)
      if (top) map.setMaxBounds(MAX_BOUNDS)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

// Landscape: opening a panel makes the map narrower without a window resize, which Leaflet cannot see.
function SizeWatcher() {
  const map = useMap()
  useEffect(() => {
    const watch = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    watch.observe(map.getContainer())
    return () => watch.disconnect()
  }, [map])
  return null
}

// Tells MapView the current zoom; also hides small names when zoomed out.
function ZoomWatcher({ onZoom }) {
  const map = useMap()
  useEffect(() => {
    const update = () => {
      map.getContainer().classList.toggle('zoomed-out', map.getZoom() < 0)
      map.getContainer().classList.toggle('zoomed-in', map.getZoom() >= 1.2) // stand codes (M1, B4...) only up close
      onZoom(map.getZoom())
    }
    update()
    map.on('zoomend', update)
    return () => map.off('zoomend', update)
  }, [map, onZoom])
  return null
}

// Mouse wheel / touchpad scroll MOVES the map (like Google Maps).
// Ctrl + wheel or touchpad pinch = zoom.
function WheelPan() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    const onWheel = (e) => {
      e.preventDefault()
      if (e.ctrlKey) {
        const point = map.mouseEventToContainerPoint(e)
        map.setZoomAround(point, map.getZoom() - e.deltaY * 0.01, { animate: false })
      } else {
        map.panBy([e.deltaX, e.deltaY], { animate: false })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [map])
  return null
}

// One pin per zone (when zoomed out): shortest queue in that zone. Tap = zoom in there.
function ZoneGroups({ groups, zoneName }) {
  const map = useMap()
  return groups.map((g) => (
    <Marker
      key={`grp-${g.zone.id}-${g.min}-${g.count}`}
      position={toLatLng([g.zone.x, g.zone.y - 40])}
      zIndexOffset={600}
      icon={pinIcon(
        `<div class="stand-pin group"><span class="badge lvl-${g.level}">${Number.isFinite(g.min) ? g.min : '•'}</span>` +
          `<span class="name">${zoneName(g.zone)} · ${g.count}</span></div>`,
      )}
      eventHandlers={{ click: () => map.flyTo(toLatLng([g.zone.x, g.zone.y + 60]), 0.75, { duration: 0.5 }) }}
    />
  ))
}

const DestinationPin = ({ name }) => (
  <div className="stand-pin destination">
    <span className="badge lvl-low">✓</span>
    <span className="name">{name}</span>
  </div>
)

// Default texts until Maria's i18n is plugged in through the `t` prop.
const DEFAULT_TEXT = { 'status.you': 'You', 'nav.avoided_label': 'Full · avoided', 'map.destination': 'destination', 'nav.recenter': 'Re-center', 'nav.loading_3d': 'Loading 3D…', 'nav.retry_3d': 'No 3D · try again', 'evac.take_me': 'Take me to the exit', 'evac.stop': 'Stop', 'evac.exit': 'EXIT' }
const standSpot = (s) => SIDE_PATHS[s.id]?.at(-1) ?? [s.x, s.y] // where its pin is
const shortName = (zone) => zone.name.split(/ \(| \+ /)[0]

/**
 * Props (all data comes from src/api.js):
 *  zones, stands        – GET /api/zones, GET /api/stands
 *  state                – GET /api/state (colors = zones[].level, pins = queues[], raining)
 *  category             – 'all' | 'food' | 'nightlife' | 'coffee' | 'stages'
 *  meZone               – zone id where "You" is shown
 *  selectedStandId      – highlighted stand
 *  route                – GET /api/route (draws `path` along the walkways in paths.js, marks `avoided`)
 *  preview              – true: only show the route (dashed, no camera); false: navigate it
 *  evacuation           – GET /api/evacuation plan (useEvacuation): shows the way out, gates, incident
 *  flows, flowColor     – GET /api/balance tips: who is sent from which queue to which (lines between stands)
 *  frame                – [[x, y], [x, y]] part of the map to keep on screen (the search bar is hidden then)
 *  zoneNotes            – { zoneId: { text, alert } } shown next to the zone name
 *  onZoneClick(id), onStandClick(id)
 *  t(key)               – optional translate function from the UI
 *                         (zones.<id>, status.you, nav.avoided_label, nav.recenter, map.destination)
 */
export default function MapView({
  zones,
  stands,
  state,
  category,
  meZone,
  selectedStandId,
  route,
  onZoneClick,
  onStandClick,
  t,
  preview = false,
  evacuation = null,
  flows = null,
  flowColor = ROUTE_COLOR,
  frame = null,
  zoneNotes = null,
}) {
  const [zoom, setZoom] = useState(START_ZOOM)
  const [following, setFollowing] = useState(true) // navigation camera behind "You"
  const [evacNav, setEvacNav] = useState(false) // "Take me to the exit": navigate your way out (flat + 3D)
  // draws the route far outside the screen too: the tilted camera sees more than the flat map
  const [renderer] = useState(() => L.svg({ padding: 3 }))
  const [map, setMap] = useState(null)
  // 3D map: loading | ready | failed. Not ready = navigation uses the flat map and switches by itself later.
  const [scene, setScene] = useState({ status: 'loading', attempt: 0 })
  const raining = !!state?.raining // at the moment shown (now or the prediction on the slider)
  const walk = useRef(null) // progress of the simulated walk
  const meMarker = useRef(null)
  const puck = useRef(null)
  const dragStart = useRef(null)
  const zoneName = (z) => (t ? t(`zones.${z.id}`) : shortName(z))
  // missing translation → t() gives back the key: use the map's own English text instead
  const text = (key) => {
    const v = t?.(key)
    return v && v !== key ? v : DEFAULT_TEXT[key]
  }
  const zoneById = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones])
  const standById = useMemo(() => Object.fromEntries(stands.map((s) => [s.id, s])), [stands])
  const codes = useMemo(() => standCodes(stands), [stands]) // M1, B4... same as in the places list
  const zoneStates = state?.zones ?? []
  const me = zoneById[meZone]
  const mePosition = useMemo(() => (me ? toLatLng([me.x, me.y]) : null), [me])

  // stands of the active chip that have a queue estimate
  const selected = standById[selectedStandId]
  const queueOf = Object.fromEntries((state?.queues ?? []).map((q) => [q.stand_id, q]))
  const pins =
    category === 'stages'
      ? []
      : category === 'all' && !flows
        ? // "All": every stand that has a place on the map; no queue estimate → grey "•"
          stands
            .filter((s) => s.x != null)
            .map((s) =>
              queueOf[s.id]
                ? { ...queueOf[s.id], stand: s }
                : { stand_id: s.id, zone_id: s.zone_id, wait_minutes: '•', queue_level: 'none', stand: s },
            )
        : (state?.queues ?? [])
            .filter((q) => (flows || q.category === category) && standById[q.stand_id]?.x != null)
            .map((q) => ({ ...q, stand: standById[q.stand_id] }))
  const named = new Set(
    pins
      .filter((p) => typeof p.wait_minutes === 'number')
      .sort((a, b) => (flows ? b.wait_minutes - a.wait_minutes : a.wait_minutes - b.wait_minutes)) // comparing: name the longest
      .slice(0, flows ? 3 : NAMED_PINS)
      .map((p) => p.stand_id),
  )

  // a chosen stand with no queue estimate (shops, Lidl...) still needs its pin
  if (selected?.x != null && !pins.some((p) => p.stand_id === selected.id)) {
    pins.push({ stand_id: selected.id, zone_id: selected.zone_id, wait_minutes: '•', queue_level: 'low', stand: selected })
  }

  // zoomed out (and nothing selected): group the stands per zone
  const grouped = zoom < GROUP_BELOW && !selected && !flows
  const groups = Object.values(
    pins.reduce((acc, p) => {
      const g = (acc[p.zone_id] ??= { zone: zoneById[p.zone_id], min: Infinity, count: 0, level: 'none' })
      g.count += 1
      if (typeof p.wait_minutes === 'number' && p.wait_minutes < g.min) {
        g.min = p.wait_minutes
        g.level = p.queue_level
      }
      return acc
    }, {}),
  ).filter((g) => g.zone)

  // route to a stand: end the line at the stand itself
  const isDestination = !!(route && selected && selected.zone_id === route.to && selected.x != null)
  const line = route?.path ? walkLine(route.path, zoneById) : null
  const points = aroundFountains(line?.length && isDestination ? endAtStand(line, selected, zoneById) : line, zoneById)
  // evacuation: your own way out (same line EvacuationLayer draws)
  const myEvac = evacuation?.zones?.find((z) => z.zone_id === meZone)
  const evacPoints = myEvac?.path?.length > 1 ? aroundFountains(walkLine(myEvac.path, zoneById), zoneById) : null
  const evacNavOn = evacNav && !!evacPoints // evacuation over → no plan → navigation to the exit stops by itself
  const navKey = evacNavOn
    ? `evac|${myEvac.gate}`
    : !preview && points?.length > 1
      ? `${route.to}|${selectedStandId ?? ''}`
      : null
  const navColor = evacNavOn ? EVAC_COLOR : ROUTE_COLOR
  const previewLine = !evacNavOn && preview && points?.length > 1 ? points.map(toLatLng) : null
  const previewing = useRef(false)
  previewing.current = !!previewLine || !!evacuation || !!frame
  // The server always routes from the start zone, so keep the first line while you walk:
  // a new one (reloaded every 10 s) could pull "You" to another alley.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const navLine = useMemo(() => (navKey ? (evacNavOn ? evacPoints : points) : null), [navKey])
  const routeLine = navLine?.map(toLatLng)
  useEffect(() => setFollowing(true), [navKey])
  useEffect(() => {
    if (!evacuation) setEvacNav(false) // the next evacuation starts with the whole way out on screen
  }, [evacuation])

  const use3d = scene.status === 'ready'
  const heat = useMemo(
    () =>
      zoneStates
        .map((zs) => ({ zs, z: zoneById[zs.id] }))
        .filter(({ zs, z }) => z && z.type !== 'outside' && GRADIENTS[zs.level][1] > 0)
        .map(({ zs, z }) => ({ x: z.x, y: z.y, radius: heatRadius(z, zs.density), color: GRADIENTS[zs.level][0], alpha: GRADIENTS[zs.level][1] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, zoneById],
  )
  // names and pins over the 3D map: zones, what the route avoids and the destination (always visible)
  const labels = zones
    .filter((z) => z.type !== 'outside')
    .map((z) => {
      const avoided = route?.avoided?.includes(z.id)
      const goal = route?.to === z.id && !isDestination
      return {
        id: z.id,
        x: z.x,
        y: z.y,
        always: avoided || goal,
        node: goal ? (
          <DestinationPin name={`${zoneName(z)} · ${text('map.destination')}`} />
        ) : (
          <div className={`zone-label ${avoided ? 'avoided' : 'stage'}`}>{avoided ? `⚠ ${text('nav.avoided_label')}` : zoneName(z)}</div>
        ),
      }
    })
  if (evacNavOn && navLine) {
    const [x, y] = navLine.at(-1)
    labels.push({ id: 'evac-exit', x, y, always: true, node: <div className="evac-gate yours"><div className="door">🚪 {text('evac.exit')}</div></div> })
  } else if (isDestination && navLine) {
    const [x, y] = navLine.at(-1)
    labels.push({ id: selected.id, x, y, always: true, node: <DestinationPin name={`${selected.name} · ${text('map.destination')}`} /> })
  }

  const start = me ? [me.x, me.y + 110] : FESTIVAL_CENTER

  return (
    <div className="map-view absolute inset-0 overflow-hidden">
      <MapContainer
        ref={setMap}
        crs={L.CRS.Simple}
        center={toLatLng(start)}
        zoom={START_ZOOM}
        maxBounds={MAX_BOUNDS}
        maxBoundsViscosity={0.8}
        minZoom={-1.5}
        maxZoom={2}
        zoomSnap={0}
        renderer={renderer}
        scrollWheelZoom={false}
        zoomControl={false}
        attributionControl={false}
        className="absolute inset-0"
      >
        {/* background: our drawn map, or the official image (washed out, see .base-map in map.css) */}
        {USE_OFFICIAL_MAP ? <ImageOverlay url="/harta.jpg" bounds={bounds} className="base-map" /> : <BaseMap zones={zones} />}

        {/* crowd heat: one soft blob per zone, colored by the server's level (decoration only: taps go through) */}
        <SVGOverlay bounds={bounds} attributes={{ viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }}>
          <defs>
            {Object.entries(GRADIENTS).map(([lvl, [color, alpha]]) => (
              <radialGradient key={lvl} id={`heat-${lvl}`}>
                <stop offset="0%" stopColor={color} stopOpacity={alpha} />
                <stop offset="60%" stopColor={color} stopOpacity={alpha * 0.55} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </radialGradient>
            ))}
          </defs>
          {zoneStates.map((zs) => {
            const z = zoneById[zs.id]
            if (!z || z.type === 'outside') return null
            return (
              <circle
                key={zs.id}
                cx={z.x}
                cy={z.y}
                r={heatRadius(z, zs.density)}
                fill={`url(#heat-${zs.level})`}
                style={{ transition: 'r .6s', pointerEvents: 'none' }}
              />
            )
          })}
        </SVGOverlay>

        {/* zone names (stages get a pill when the "Stages" chip is on) */}
        {zones
          .filter((z) => z.type !== 'outside')
          .map((z) => {
            const avoided = route?.avoided?.includes(z.id)
            const isStage = category === 'stages' && z.type === 'stage'
            const note = zoneNotes?.[z.id]
            const cls = avoided || note?.alert ? 'avoided' : isStage || note ? 'stage' : grouped ? 'hidden' : ''
            const label = avoided ? `⚠ ${text('nav.avoided_label')}` : note ? `${zoneName(z)} ${note.text}` : zoneName(z)
            return (
              <Marker
                key={`lbl-${z.id}-${cls}-${note?.text ?? ''}`}
                position={toLatLng([z.x, avoided ? z.y : z.y + (z.id === meZone ? 52 : 34)])}
                zIndexOffset={avoided ? 1500 : -100}
                icon={pinIcon(`<div class="zone-label ${cls}">${label}</div>`)}
                eventHandlers={{ click: () => onZoneClick?.(z.id) }}
              />
            )
          })}

        {routeLine && (
          <>
            <Polyline positions={routeLine} pathOptions={{ color: '#fff', weight: 12, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
            <Polyline positions={routeLine} pathOptions={{ color: navColor, weight: 7, lineCap: 'round', lineJoin: 'round' }} />
            <Polyline positions={routeLine} pathOptions={{ color: '#fff', weight: 3, dashArray: '0.1 12', lineCap: 'round' }} />
          </>
        )}

        {/* route preview: thinner, dashed, no camera — navigation starts with "Take me" */}
        {previewLine && (
          <>
            <Polyline positions={previewLine} pathOptions={{ color: '#fff', weight: 10, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }} />
            <Polyline positions={previewLine} pathOptions={{ color: ROUTE_COLOR, weight: 5, opacity: 0.85, dashArray: '10 9', lineCap: 'round', lineJoin: 'round' }} />
          </>
        )}

        {/* who goes where: thicker = more people */}
        {flows
          ?.flatMap(({ from_stand_id, to }) => to.map((tip) => ({ from_stand_id, ...tip })))
          .sort((a, b) => b.people - a.people)
          .slice(0, MAX_FLOWS)
          .map(({ from_stand_id, stand_id, people }) => (
            <Polyline
              key={`${from_stand_id}-${stand_id}-${flowColor}`}
              className="evac-flow"
              positions={[from_stand_id, stand_id].map((id) => toLatLng(standSpot(standById[id])))}
              pathOptions={{ color: flowColor, weight: Math.min(1.5 + people / 4, 6), opacity: 0.75, dashArray: '14 10', lineCap: 'round' }}
              interactive={false}
            />
          ))}

        {grouped ? (
          <ZoneGroups groups={groups} zoneName={zoneName} />
        ) : (
          pins.map((p) => {
            const isSel = p.stand_id === selectedStandId
            const dest = isSel && isDestination
            const cls = dest ? 'destination' : isSel ? 'selected' : named.has(p.stand_id) ? (flows ? 'longest' : '') : 'compact'
            const name = dest ? `${p.stand.name} · ${text('map.destination')}` : p.stand.name
            return (
              <Marker
                key={`${p.stand_id}-${p.wait_minutes}-${cls}`}
                position={toLatLng(standSpot(p.stand))}
                zIndexOffset={isSel ? 1000 : named.has(p.stand_id) ? 500 : 0}
                icon={pinIcon(
                  `<div class="stand-pin ${cls}">` +
                    `<span class="badge lvl-${p.queue_level}">${dest ? '✓' : p.wait_minutes}</span>` +
                    (codes[p.stand_id] ? `<span class="code" style="background:${codes[p.stand_id].color}">${codes[p.stand_id].code}</span>` : '') +
                    `<span class="name">${name}</span></div>`,
                )}
                eventHandlers={{ click: () => onStandClick?.(p.stand_id) }}
              />
            )
          })
        )}

        {/* Lidl is a landmark: tap the building to open it */}
        {standById.lidl && (
          <Marker
            position={toLatLng([1707, 429])}
            icon={pinIcon('<div class="landmark" role="button" aria-label="Lidl"></div>')}
            eventHandlers={{ click: () => onStandClick?.('lidl') }}
          />
        )}

        {/* "You" = planet Nibiru */}
        {me && !zoneNotes && (
          <Marker
            ref={meMarker}
            position={mePosition}
            zIndexOffset={2000}
            icon={pinIcon(`<div class="me-pin on-map"><div class="planet"></div><div class="lbl">${text('status.you')}</div></div>`)}
          />
        )}

        {navLine && !use3d && (
          <NavCamera line={navLine} following={following} toLatLng={toLatLng} meMarker={meMarker} puck={puck} walk={walk} />
        )}
        {evacuation && <EvacuationLayer plan={evacuation} meZone={meZone} zoneById={zoneById} toLatLng={toLatLng} t={t} navigating={!!navLine} />}
        <CenterOnYou home={me} navigating={!!navLine} previewing={previewing} />
        <FitPreview line={frame ? frame.map(toLatLng) : previewLine} top={frame ? 40 : undefined} />
        <SizeWatcher />
        <ZoomWatcher onZoom={setZoom} />
        <WheelPan />
        {/* letters (A, B, J...) are drawn on the map: an invisible tap area opens their zone */}
        {LETTER_SPOTS.map(({ zone, at }) => (
          <Marker
            key={`hit-${zone}-${at}`}
            position={toLatLng(at)}
            icon={pinIcon('<div class="letter-hit" role="button"></div>')}
            eventHandlers={{ click: () => onZoneClick?.(zone) }}
          />
        ))}
      </MapContainer>

      {raining && !frame && <Rain paused={!!navLine && use3d} />}

      {/* Evacuation navigation */}
      {evacPoints && !navLine && (
        <button className="evac-go" onClick={() => setEvacNav(true)}>
          <Navigation size={18} />
          <span>{text('evac.take_me')}</span>
        </button>
      )}

      {evacNavOn && (
        <button className="evac-go stop" onClick={() => setEvacNav(false)}>
          <X size={18} />
          <span>{text('evac.stop')}</span>
        </button>
      )}

      {/* ⓘ legend: hidden while navigating or evacuating (the camera and the banners need the screen) */}
      {!navLine && !evacuation && !frame && <MapLegend t={t} />}
      {!navLine && !evacuation && !frame && (
        <PlacesList stands={stands} codes={codes} queues={state?.queues} zoneName={zoneName} zoneById={zoneById} onPick={onStandClick} t={t} />
      )}

      {map && scene.status !== 'failed' && (
        <NavScene
          key={scene.attempt}
          attempt={scene.attempt}
          map={map}
          mapHeight={H}
          line={use3d ? navLine : null}
          following={following}
          heat={heat}
          labels={labels}
          raining={raining}
          routeColor={navColor}
          walk={walk}
          youLabel={text('status.you')}
          onReady={() => setScene((s) => ({ ...s, status: 'ready' }))}
          onFail={(reason) =>
            setScene((s) => ({ status: s.attempt < (reason === 'stopped' ? 12 : TRIES_3D - 1) ? 'loading' : 'failed', attempt: s.attempt + 1, reason }))
          }
          onGrab={() => setFollowing(false)}
        />
      )}

      {navLine && following && !use3d && (
        <>
          {/* dragging or scrolling lets go of the camera, like Google Maps */}
          <div
            className="absolute inset-0 z-[900] touch-none"
            onPointerDown={(e) => (dragStart.current = [e.clientX, e.clientY])}
            onPointerMove={(e) => {
              if (!e.buttons || !dragStart.current) return
              const [x, y] = dragStart.current
              if (Math.hypot(e.clientX - x, e.clientY - y) > 8) setFollowing(false)
            }}
            onWheel={() => setFollowing(false)}
          />
          <div ref={puck} className="nav-puck">
            <div className="beam" />
            <div className="me-pin">
              <div className="planet" />
              <div className="lbl">{text('status.you')}</div>
            </div>
          </div>
        </>
      )}
      {navLine && scene.status === 'loading' && (
        <div className="absolute top-[30%] left-3 z-[900] flex items-center gap-2 rounded-full bg-white/90 px-3 py-2 text-xs font-bold text-brand-purple shadow-lg">
          <LoaderCircle size={14} className="animate-spin" />
          {text('nav.loading_3d')}
        </div>
      )}
      {navLine && scene.status === 'failed' && (
        <button
          onClick={() => setScene({ status: 'loading', attempt: 0 })}
          className="absolute top-[30%] left-3 z-[900] flex items-center gap-2 rounded-full bg-white/90 px-3 py-2 text-xs font-bold text-brand-purple shadow-lg transition active:scale-95"
        >
          <RotateCw size={14} />
          {text('nav.retry_3d')} ({scene.reason})
        </button>
      )}
      {navLine && !following && (
        <button
          onClick={() => setFollowing(true)}
          className="absolute top-[45%] right-3 z-[900] flex items-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-bold text-brand-purple shadow-lg transition active:scale-95"
        >
          <LocateFixed size={18} />
          {text('nav.recenter')}
        </button>
      )}
    </div>
  )
}
