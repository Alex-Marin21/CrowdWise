import { useEffect, useState } from 'react'
import { getRoute } from '../api.js'

// Route while it is on screen: reload on from/to/slider change and every 10 s.
export function useRoute(from, to, minutesAhead) {
  const [route, setRoute] = useState(null)

  useEffect(() => {
    if (!from || !to) {
      setRoute(null)
      return
    }
    let alive = true
    const load = () =>
      getRoute(from, to, minutesAhead)
        .then((r) => alive && setRoute(r))
        .catch(() => {})
    load()
    const id = setInterval(load, 10000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [from, to, minutesAhead])

  return route
}
