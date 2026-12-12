import { useEffect, useState } from 'react'
import { getEvacuation } from '../api.js'

// Evacuation plan while evacuation mode is on. `active` false → null.
// Reloads every 10 s (the crowd moves) and when the slider changes.
export function useEvacuation(active, incidentZone, minutesAhead = 0) {
  const [plan, setPlan] = useState(null)
  useEffect(() => {
    if (!active) {
      setPlan(null)
      return
    }
    let alive = true
    const load = () =>
      getEvacuation(incidentZone ?? null, minutesAhead)
        .then((p) => alive && setPlan(p))
        .catch(() => {})
    load()
    const id = setInterval(load, 10000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [active, incidentZone, minutesAhead])
  return plan
}