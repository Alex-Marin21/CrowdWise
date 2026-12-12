import { useEffect, useState } from 'react'
import { getRoute } from '../api.js'

// Walking time (eta_minutes from GET /api/route) from one zone to many zones.
// Returns { [zoneId]: minutes }; a zone is missing while it is still loading.
export function useWalkTimes(from, zoneIds, minutesAhead) {
  const key = [...new Set(zoneIds)].sort().join(',')
  const [walks, setWalks] = useState({})

  useEffect(() => {
    let alive = true
    const ids = key ? key.split(',') : []
    Promise.all(
      ids.map((id) =>
        id === from
          ? Promise.resolve([id, 1])
          : getRoute(from, id, minutesAhead)
              .then((r) => [id, r.eta_minutes])
              .catch(() => [id, null]),
      ),
    ).then((entries) => alive && setWalks(Object.fromEntries(entries)))
    return () => {
      alive = false
    }
  }, [from, key, minutesAhead])

  return walks
}
