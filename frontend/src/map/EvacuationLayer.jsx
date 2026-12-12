import { useEffect } from 'react'
import L from 'leaflet'
import { Marker, Polyline, useMap } from 'react-leaflet'
import { aroundFountains, walkLine } from './paths.js'
import { uiInsets } from './layout.js'

// Evacuation mode on the map (plan = GET /api/evacuation, Vlad's model):
//  - the incident zone: red, pulsing, nobody walks through it
//  - every zone's way out: thin green arrows-lines to its gate
//  - YOUR way out: thick green line, from "You" to your gate
//  - the gates: EXIT + how many people go there + when it is clear
const EVAC_COLOR = '#16a34a'
const DEFAULT_TEXT = { 'evac.exit': 'EXIT', 'evac.your_exit': 'Your exit', 'evac.incident': 'Incident', 'evac.clear_in': 'clear in' }

const icon = (html) => L.divIcon({ className: 'pin', html, iconSize: [0, 0] })

export default function EvacuationLayer({ plan, meZone, zoneById, toLatLng, t }) {
  const map = useMap()
  const text = (k) => (t ? t(k) : DEFAULT_TEXT[k])
  const line = (path) => aroundFountains(path.length > 1 ? walkLine(path, zoneById) : null, zoneById)
  const mine = plan.zones.find((z) => z.zone_id === meZone)
  const myLine = mine?.path?.length > 1 ? line(mine.path) : null
  const key = myLine ? JSON.stringify(myLine) : null

  // dim the normal pins while evacuating
  useEffect(() => {
    const el = map.getContainer()
    el.classList.add('evacuating')
    return () => el.classList.remove('evacuating')
  }, [map])

  // show your whole way out in the free part of the screen (again after a rotation)
  useEffect(() => {
    if (!myLine) return
    const fit = (animate) => {
      const i = uiInsets(map.getContainer())
      const opts = {
        // + room for the EXIT labels at the ends of the line
        paddingTopLeft: [i.left + 90, i.top + 30],
        paddingBottomRight: [i.right + 90, i.bottom],
        maxZoom: 0.5,
      }
      const b = L.latLngBounds(myLine.map(toLatLng))
      if (animate) map.flyToBounds(b, { ...opts, duration: 0.6 })
      else map.fitBounds(b, { ...opts, animate: false })
    }
    fit(true)
    const onResize = () => fit(false)
    map.on('resize', onResize)
    return () => map.off('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const incident = zoneById[plan.incident_zone]
  return (
    <>
      {/* everybody's way out (thin) */}
      {plan.zones
        .filter((z) => z.zone_id !== meZone && z.path.length > 1)
        .map((z) => {
          const pts = line(z.path)
          return pts ? (
            <Polyline
              key={`evac-${z.zone_id}`}
              positions={pts.map(toLatLng)}
              pathOptions={{ color: EVAC_COLOR, weight: 4, opacity: 0.45, dashArray: '2 10', lineCap: 'round', className: 'evac-flow' }}
            />
          ) : null
        })}

      {/* your way out (thick) */}
      {myLine && (
        <>
          <Polyline positions={myLine.map(toLatLng)} pathOptions={{ color: '#fff', weight: 13, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={myLine.map(toLatLng)} pathOptions={{ color: EVAC_COLOR, weight: 8, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline
            positions={myLine.map(toLatLng)}
            pathOptions={{ color: '#fff', weight: 3, dashArray: '1 14', lineCap: 'round', className: 'evac-flow' }}
          />
        </>
      )}

      {/* the incident */}
      {incident && (
        <Marker
          position={toLatLng([incident.x, incident.y])}
          zIndexOffset={2500}
          interactive={false}
          icon={icon(`<div class="evac-incident"><div class="ring"></div><div class="tag">⚠ ${text('evac.incident')}</div></div>`)}
        />
      )}

      {/* the gates */}
      {plan.gates.map((g) => {
        const z = zoneById[g.gate]
        if (!z) return null
        const yours = mine?.gate === g.gate
        return (
          <Marker
            key={`gate-${g.gate}`}
            position={toLatLng([z.x, z.y])}
            zIndexOffset={2600}
            interactive={false}
            icon={icon(
              `<div class="evac-gate ${yours ? 'yours' : ''}"><div class="door">🚪 ${text('evac.exit')}</div>` +
                `<div class="info">${yours ? `${text('evac.your_exit')} · ` : ''}${Math.round(g.share * 100)}% · ${text('evac.clear_in')} ${Math.round(g.clear_minutes)} min</div></div>`,
            )}
          />
        )
      })}
    </>
  )
}