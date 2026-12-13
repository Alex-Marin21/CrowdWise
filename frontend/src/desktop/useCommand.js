import { useEffect, useState } from 'react'
import { get } from './api.js'

export const HORIZONS = [0, 15, 30, 60]

// Asks again `seconds` after each answer (never two at the same time). `key` changed = ask right away.
// Keeps the last good answer when the server does not respond.
function usePoll(load, seconds, key) {
  const [data, setData] = useState(null)
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    let alive = true
    let timer
    const run = async () => {
      try {
        const d = await load()
        if (!alive) return
        setData(d)
        setOffline(false)
      } catch {
        if (!alive) return
        setOffline(true)
      }
      timer = setTimeout(run, seconds * 1000)
    }
    run()
    return () => {
      alive = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, key])
  return [data, offline]
}

const byId = (state) => Object.fromEntries(state.zones.map((z) => [z.id, z]))

// Everything the Command Center shows, from one moment of the replay.
export function useCommand(reload) {
  const [live, offline] = usePoll(async () => {
    const [report, ...states] = await Promise.all([get('/api/command'), ...HORIZONS.map((m) => get('/api/state', { minutes_ahead: m }))])
    return { report, now: states[0], states: Object.fromEntries(states.map((s, i) => [HORIZONS[i], byId(s)])) }
  }, 2, reload)
  const [timeline] = usePoll(() => get('/api/command/timeline'), 10, reload)
  const [evacuation] = usePoll(() => get('/api/evacuation'), 10, reload)
  return { ...live, timeline, evacuation, offline }
}

export function useEvacuationAt(zone, reload) {
  const [plan] = usePoll(() => (zone ? get('/api/evacuation', { incident_zone: zone }) : Promise.resolve(null)), 10, `${zone}|${reload}`)
  return zone && plan?.incident_zone === zone ? plan : null
}

const levelOf = (d) => (d >= 0.8 ? 'high' : d >= 0.5 ? 'medium' : 'low')

// The predicted zones after the people moved by these decisions. A simulation: the replay does not react.
export function withMoves(states, decisions, zones) {
  const moves = decisions.flatMap((d) => d.moves ?? [])
  if (!states || !moves.length) return states
  const result = { ...states }
  const capacity = Object.fromEntries(zones.map((z) => [z.id, z.capacity]))
  const add = (id, n) => {
    const count = Math.max(0, result[id].count + n)
    const density = count / capacity[id]
    result[id] = { ...result[id], count, density, level: levelOf(density) }
  }
  for (const m of moves) {
    add(m.from, -m.people)
    add(m.to, m.people)
  }
  return result
}
