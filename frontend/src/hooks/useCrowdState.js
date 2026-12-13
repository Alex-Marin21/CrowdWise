import { useEffect, useState } from 'react'
import { getState } from '../api.js'

// Polls GET /api/state every 2 s and right away when minutesAhead changes.
// `reload`: change it to ask again right away (the demo panel moved the clock).
// On error it keeps the last good state and sets offline = true.
export function useCrowdState(minutesAhead, reload = 0) {
  const [state, setState] = useState(null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const s = await getState(minutesAhead)
        if (alive) {
          setState(s)
          setOffline(false)
        }
      } catch {
        if (alive) setOffline(true)
      }
    }
    load()
    const id = setInterval(load, 2000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [minutesAhead, reload])

  return { state, offline }
}
