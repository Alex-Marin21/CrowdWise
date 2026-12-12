import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { ImageOverlay, MapContainer, Marker, Polyline, SVGOverlay, useMap } from 'react-leaflet'
import { useI18n } from '../i18n/I18nContext.jsx'

// Official map image is 1920 x 1008 px (contract section 4)
const W = 1920
const H = 1008
const bounds = [[0, 0], [H, W]]
const toLatLng = ([x, y]) => [H - y, x]
const CORE = [toLatLng([700, 930]), toLatLng([1760, 170])] // the festival itself, no parking/camping

const GRADIENTS = {
  low: ['#22c55e', 0.25],
  medium: ['#f59e0b', 0.4],
  high: ['#ef4444', 0.55],
}

function heatRadius(zone, density) {
  return (20 + Math.sqrt(zone.capacity) * 0.85) * (0.6 + Math.min(density, 1.3) * 0.5)
}

// Route on screen → fit the route. Otherwise → zoom in around "You".
function FitTo({ points, home }) {
  const map = useMap()
  const key = points ? JSON.stringify(points) : 'home'
  useEffect(() => {
    if (points?.length > 1) {
      map.flyToBounds(L.latLngBounds(points.map(toLatLng)), { paddingTopLeft: [30, 150], paddingBottomRight: [90, 230], duration: 0.6 })
    } else if (home) {
      // shift the center down so "You" sits above the bottom sheet
      map.flyTo(toLatLng([home.x, home.y + 170]), -0.5, { duration: 0.6 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

const pinIcon = (html) => L.divIcon({ className: 'pin', html, iconSize: [0, 0] })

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
}) {
  const { t } = useI18n()
  const zoneById = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones])
  const standById = useMemo(() => Object.fromEntries(stands.map((s) => [s.id, s])), [stands])
  const zoneStates = state?.zones ?? []
  const me = zoneById[meZone]

  // stands of the active chip that have a queue estimate
  const pins =
    category === 'stages'
      ? []
      : (state?.queues ?? [])
          .filter((q) => q.category === category && standById[q.stand_id])
          .map((q) => ({ ...q, stand: standById[q.stand_id] }))

  const routeLine = route?.points?.length > 1 ? route.points.map(toLatLng) : null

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
      <ImageOverlay url="/harta.jpg" bounds={bounds} opacity={0.85} />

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
          const label = avoided ? `⚠ ${t('nav.avoided_label')}` : t(`zones.${z.id}`)
          return (
            <Marker
              key={`lbl-${z.id}-${cls}`}
              position={toLatLng([z.x, z.y + 34])}
              icon={pinIcon(`<div class="zone-label ${cls}">${label}</div>`)}
              eventHandlers={{ click: () => onZoneClick?.(z.id) }}
            />
          )
        })}

      {pins.map((p) => (
        <Marker
          key={`${p.stand_id}-${p.wait_minutes}-${p.stand_id === selectedStandId}`}
          position={toLatLng([p.stand.x, p.stand.y])}
          zIndexOffset={p.stand_id === selectedStandId ? 1000 : 0}
          icon={pinIcon(
            `<div class="stand-pin ${p.stand_id === selectedStandId ? 'selected' : ''}">` +
              `<span class="badge lvl-${p.queue_level}">${p.wait_minutes}</span>` +
              `<span class="name">${p.stand.name}</span></div>`,
          )}
          eventHandlers={{ click: () => onStandClick?.(p.stand_id) }}
        />
      ))}

      {routeLine && (
        <>
          <Polyline positions={routeLine} pathOptions={{ color: '#fff', weight: 11, opacity: 0.9, lineCap: 'round' }} />
          <Polyline
            positions={routeLine}
            pathOptions={{ color: '#d4148a', weight: 7, dashArray: '0.1 14', lineCap: 'round' }}
          />
        </>
      )}

      {me && (
        <Marker
          position={toLatLng([me.x, me.y])}
          zIndexOffset={2000}
          icon={pinIcon(`<div class="me-pin"><div class="dot"></div><div class="lbl">${t('status.you')}</div></div>`)}
        />
      )}

      <FitTo points={route?.points} home={me} />
    </MapContainer>
  )
}
