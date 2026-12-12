import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { ImageOverlay, MapContainer, Marker, Polyline, SVGOverlay, useMap } from 'react-leaflet'
import BaseMap from './BaseMap.jsx'
import './map.css'

// Official map image is 1920 x 1008 px (contract section 4)
const W = 1920
const H = 1008
const bounds = [[0, 0], [H, W]]
const toLatLng = ([x, y]) => [H - y, x]
const CORE = [toLatLng([700, 930]), toLatLng([1760, 170])] // the festival itself, no parking/camping

// Figma v2: only crowded zones get a soft blob; quiet zones stay clean.
const GRADIENTS = {
  low: ['#22c55e', 0],
  medium: ['#f59e0b', 0.22],
  high: ['#ef4444', 0.5],
}
const ROUTE_COLOR = '#d6158c' // NIBIRU pink
const USE_OFFICIAL_MAP = false
const NAMED_PINS = 6 // stand names shown only for the fastest ones (+ selected), like the design

function heatRadius(zone, density) {
  return (30 + Math.sqrt(zone.capacity) * 0.9) * (0.6 + Math.min(density, 1.3) * 0.5)
}

// Route on screen → fit the route. Otherwise → zoom in around "You".
function FitTo({ points, home }) {
  const map = useMap()
  const key = points ? JSON.stringify(points) : 'home'
  useEffect(() => {
    if (points?.length > 1) {
      map.flyToBounds(L.latLngBounds(points.map(toLatLng)), { paddingTopLeft: [30, 150], paddingBottomRight: [90, 230], maxZoom: 0, duration: 0.6 })
    } else if (home) {
      // shift the center down so "You" sits above the bottom sheet
      map.flyTo(toLatLng([home.x, home.y + 120]), 0, { duration: 0.6 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

// Hide stand names / zone names when zoomed out, so the map stays readable.
function ZoomClass() {
  const map = useMap()
  useEffect(() => {
    const update = () => map.getContainer().classList.toggle('zoomed-out', map.getZoom() < 0)
    update()
    map.on('zoomend', update)
    return () => map.off('zoomend', update)
  }, [map])
  return null
}

// Default texts until Maria's i18n is plugged in through the `t` prop.
const DEFAULT_TEXT = { 'status.you': 'You', 'nav.avoided_label': 'Full · avoided', 'map.destination': 'destination' }
const shortName = (zone) => zone.name.split(/ \(| \+ /)[0]

// The server route ends at the zone center. If the stand comes before that center,
// stop the line at the stand (no back-and-forth); otherwise walk on to the stand.
function endAtStand(points, stand) {
  const target = [stand.x, stand.y]
  if (points.length < 2) return [...points, target]
  const prev = points[points.length - 2]
  const center = points[points.length - 1]
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  return dist(prev, target) < dist(prev, center)
    ? [...points.slice(0, -1), target] // stand is on the way → end there
    : [...points, target] // stand is past the center → keep going
}

const pinIcon = (html) => L.divIcon({ className: 'pin', html, iconSize: [0, 0] })

/**
 * Props (all data comes from src/api.js):
 *  zones, stands        – GET /api/zones, GET /api/stands
 *  state                – GET /api/state (colors = zones[].level, pins = queues[])
 *  category             – 'food' | 'nightlife' | 'coffee' | 'stages'
 *  meZone               – zone id where "You" is shown
 *  selectedStandId      – highlighted stand
 *  route                – GET /api/route (draws `points`, marks `avoided`)
 *  onZoneClick(id), onStandClick(id)
 *  t(key)               – optional translate function from the UI
 *                         (zones.<id>, status.you, nav.avoided_label, map.destination)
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
}) {
  const zoneName = (z) => (t ? t(`zones.${z.id}`) : shortName(z))
  const text = (key) => (t ? t(key) : DEFAULT_TEXT[key])
  const zoneById = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones])
  const standById = useMemo(() => Object.fromEntries(stands.map((s) => [s.id, s])), [stands])
  const zoneStates = state?.zones ?? []
  const me = zoneById[meZone]

  // stands of the active chip that have a queue estimate
  const selected = standById[selectedStandId]
  const pins =
    category === 'stages'
      ? []
      : (state?.queues ?? [])
          .filter((q) => q.category === category && standById[q.stand_id]?.x != null)
          .map((q) => ({ ...q, stand: standById[q.stand_id] }))
  const named = new Set(
    [...pins].sort((a, b) => a.wait_minutes - b.wait_minutes).slice(0, NAMED_PINS).map((p) => p.stand_id),
  )

  // route to a stand: the server route ends at the zone center, so walk the last bit to the stand
  const isDestination = !!(route && selected && selected.zone_id === route.to && selected.x != null)
  const points = route?.points ? (isDestination ? endAtStand(route.points, selected) : route.points) : null
  const routeLine = points?.length > 1 ? points.map(toLatLng) : null

  return (
    <MapContainer
      crs={L.CRS.Simple}
      bounds={CORE}
      maxBounds={[[-300, -300], [H + 300, W + 300]]}
      minZoom={-2}
      maxZoom={1.5}
      zoomSnap={0.25}
      zoomControl={false}
      attributionControl={false}
      className="absolute inset-0"
    >
      {/* official map, washed out to the pale Figma look (see .base-map in map.css) */}
      {USE_OFFICIAL_MAP ? <ImageOverlay url="/harta.jpg" bounds={bounds} className="base-map" /> : <BaseMap zones={zones} />} 

      {/* crowd heat: one soft blob per zone, colored by the server's level */}
      <SVGOverlay bounds={bounds} interactive attributes={{ viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }}>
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
              style={{ cursor: 'pointer', transition: 'r .6s' }}
              onClick={() => onZoneClick?.(zs.id)}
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
          const cls = avoided ? 'avoided' : isStage ? 'stage' : ''
          const label = avoided ? `⚠ ${text('nav.avoided_label')}` : zoneName(z)
          return (
            <Marker
              key={`lbl-${z.id}-${cls}`}
              position={toLatLng([z.x, avoided ? z.y : z.y + 34])}
              zIndexOffset={avoided ? 1500 : -100}
              icon={pinIcon(`<div class="zone-label ${cls}">${label}</div>`)}
              eventHandlers={{ click: () => onZoneClick?.(z.id) }}
            />
          )
        })}

      {routeLine && (
        <>
          <Polyline positions={routeLine} pathOptions={{ color: '#fff', weight: 12, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={routeLine} pathOptions={{ color: ROUTE_COLOR, weight: 7, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={routeLine} pathOptions={{ color: '#fff', weight: 3, dashArray: '0.1 12', lineCap: 'round' }} />
        </>
      )}

      {pins.map((p) => {
        const isSel = p.stand_id === selectedStandId
        const dest = isSel && isDestination
        const cls = dest ? 'destination' : isSel ? 'selected' : named.has(p.stand_id) ? '' : 'compact'
        const name = dest ? `${p.stand.name} · ${text('map.destination')}` : p.stand.name
        return (
          <Marker
            key={`${p.stand_id}-${p.wait_minutes}-${cls}`}
            position={toLatLng([p.stand.x, p.stand.y])}
            zIndexOffset={isSel ? 1000 : named.has(p.stand_id) ? 500 : 0}
            icon={pinIcon(
              `<div class="stand-pin ${cls}">` +
                `<span class="badge lvl-${p.queue_level}">${dest ? '✓' : p.wait_minutes}</span>` +
                `<span class="name">${name}</span></div>`,
            )}
            eventHandlers={{ click: () => onStandClick?.(p.stand_id) }}
          />
        )
      })}

      {me && (
        <Marker
          position={toLatLng([me.x, me.y])}
          zIndexOffset={2000}
          icon={pinIcon(`<div class="me-pin"><div class="dot"></div><div class="lbl">${text('status.you')}</div></div>`)}
        />
      )}

      <FitTo points={points} home={me} />
      <ZoomClass />
    </MapContainer>
  )
}
