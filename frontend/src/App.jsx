import { useEffect, useState } from 'react'
import { MINUTES_AHEAD, getStands, getZones } from './api.js'
import { useCrowdState } from './hooks/useCrowdState.js'
import { useRoute } from './hooks/useRoute.js'
import MapView from './map/MapView.jsx'

// Map test screen (Alexia). Maria's UI (panels, slider, RO/EN) replaces the
// small dev bar below; MapView and api.js stay the same.
const ME_ZONE = 'nibiru_square' // no GPS in the demo
const CATEGORIES = ['food', 'nightlife', 'coffee', 'stages']

export default function App() {
  const [zones, setZones] = useState([])
  const [stands, setStands] = useState([])
  const [minutesAhead, setMinutesAhead] = useState(0)
  const [category, setCategory] = useState('food')
  const [target, setTarget] = useState(null) // zone id to route to
  const [selectedStandId, setSelectedStandId] = useState(null)

  const { state, offline } = useCrowdState(minutesAhead)
  const route = useRoute(ME_ZONE, target, minutesAhead)

  useEffect(() => {
    getZones().then(setZones).catch(() => {})
    getStands().then((list) => setStands(list.filter((s) => s.zone_id))).catch(() => {})
  }, [])

  const openStand = (id) => {
    setSelectedStandId(id)
    setTarget(stands.find((s) => s.id === id)?.zone_id ?? null)
  }

  return (
    <div className="relative mx-auto h-full max-w-[480px] overflow-hidden">
      {zones.length > 0 && (
        <MapView
          zones={zones}
          stands={stands}
          state={state}
          category={category}
          meZone={ME_ZONE}
          selectedStandId={selectedStandId}
          route={route}
          onZoneClick={(id) => {
            setSelectedStandId(null)
            setTarget(id)
          }}
          onStandClick={openStand}
        />
      )}

      {/* dev bar: only for testing the map */}
      <div className="absolute inset-x-2 top-2 z-[1000] space-y-2 rounded-2xl bg-white/95 p-2 text-sm shadow-lg">
        <div className="flex gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`flex-1 rounded-full px-2 py-1 ${category === c ? 'bg-gray-900 text-white' : 'bg-gray-100'}`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {MINUTES_AHEAD.map((m) => (
            <button
              key={m}
              onClick={() => setMinutesAhead(m)}
              className={`flex-1 rounded-full px-2 py-1 ${minutesAhead === m ? 'bg-violet-600 text-white' : 'bg-gray-100'}`}
            >
              {m === 0 ? 'now' : `+${m}`}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between px-1 text-xs text-gray-600">
          <span>
            {offline ? 'offline · ' : ''}
            {state?.time ?? '…'}
            {state?.is_prediction ? ' · estimate' : ''}
          </span>
          <span>{state?.alerts?.length ?? 0} alerts</span>
        </div>
        {route && (
          <div className="flex items-center justify-between rounded-xl bg-gray-50 px-2 py-1 text-xs">
            <span>
              {route.path.join(' → ')} · {route.eta_minutes} min
              {route.avoided?.length ? ` · avoids ${route.avoided.join(', ')}` : ''}
            </span>
            <button onClick={() => { setTarget(null); setSelectedStandId(null) }} className="ml-2 font-bold">
              ✕
            </button>
          </div>
        )}
        {!route && <p className="px-1 text-xs text-gray-400">Tap a zone or a stand to draw the route from “You”.</p>}
      </div>
    </div>
  )
}
