// The ONLY place in the app that talks to the server (see shared/contract.md).
// VITE_LIVE=1 (the Vercel build, see vercel.json) = real data from the server of the same site.
// Without it: mocks. Flip USE_MOCK to false when Alex's FastAPI runs on localhost:8000.
import zonesFile from '@shared/zones.json'
import standsFile from '@shared/stands.json'
import graphMock from '@shared/graph.json'
import state0 from '@shared/mock_state_0.json'
import state15 from '@shared/mock_state_15.json'
import state30 from '@shared/mock_state_30.json'
import state60 from '@shared/mock_state_60.json'
import routeMock from '@shared/mock_route.json'
import { evacuationPlan } from './evacuation.js'

const LIVE = Boolean(import.meta.env.VITE_LIVE)
export const USE_MOCK = !LIVE
export const API_BASE = LIVE ? '' : 'http://localhost:8000'
export const MINUTES_AHEAD = [0, 15, 30, 60]

export class ApiError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

// Hidden demo panel (DemoPanel.jsx): moves the clock and the rain, only for this browser tab.
// { offset: simulated seconds, rain: undefined | 'off' | ISO time it starts }
const DEMO_KEY = 'crowdwise_demo'
const loadDemo = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DEMO_KEY)) ?? { offset: 0 }
  } catch {
    return { offset: 0 }
  }
}
let demo = loadDemo()
export const getDemo = () => demo
export function setDemo(next) {
  demo = next
  try {
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(next))
  } catch {
    /* storage not available: lost on refresh */
  }
}
function withDemo(path) {
  const q = new URLSearchParams()
  if (demo.offset) q.set('demo_offset', demo.offset)
  if (demo.rain) q.set('demo_rain', demo.rain)
  return q.size ? `${path}${path.includes('?') ? '&' : '?'}${q}` : path
}

async function get(path) {
  let res
  try {
    res = await fetch(API_BASE + withDemo(path))
  } catch {
    throw new ApiError('offline', 'Server not reachable')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const err = body?.error ?? {}
    throw new ApiError(err.code ?? 'internal_error', err.message ?? res.statusText)
  }
  return body
}

// zones.json / stands.json wrap the arrays: {"zones": [...]}, {"stands": [...]}
const zonesMock = zonesFile.zones ?? zonesFile
const standsMock = standsFile.stands ?? standsFile
const mockStates = Object.fromEntries(
  Object.entries({ 0: state0, 15: state15, 30: state30, 60: state60 }).map(([m, s]) => [m, withQueues(s)]),
)
const delay = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60))

export function getZones() {
  return USE_MOCK ? delay(zonesMock) : get('/api/zones')
}

export function getStands(zoneId) {
  if (USE_MOCK) return delay(zoneId ? standsMock.filter((s) => s.zone_id === zoneId) : standsMock)
  return get('/api/stands' + (zoneId ? `?zone_id=${encodeURIComponent(zoneId)}` : ''))
}

export function getState(minutesAhead = 0) {
  if (USE_MOCK) return delay(mockStates[minutesAhead] ?? mockStates[0])
  return get(`/api/state?minutes_ahead=${minutesAhead}`)
}

export function getRoute(from, to, minutesAhead = 0) {
  if (USE_MOCK) {
    try {
      return delay(mockRoute(from, to, minutesAhead))
    } catch (e) {
      return Promise.reject(e)
    }
  }
  const q = new URLSearchParams({ from, to, minutes_ahead: String(minutesAhead) })
  return get(`/api/route?${q}`)
}

// Evacuation plan (Vlad's model) for an incident in `incidentZone` (or null = everyone out).
// Live: GET /api/evacuation (PROPOSAL, not in the contract yet: same JSON as prediction/evacuation.py).
// Evacuation plan (Vlad's model) for an incident in `incidentZone` (or null = everyone out).
// Server first (GET /api/evacuation, PROPOSAL: same JSON as prediction/evacuation.py).
// No server endpoint yet / it fails → the same model computed here, from /api/state (backup only).
const localEvacuation = (state, incidentZone, minutesAhead) => {
  const counts = Object.fromEntries(state.zones.map((z) => [z.id, z.count]))
  return { ...evacuationPlan(zonesMock, graphMock.edges, counts, incidentZone), minutes_ahead: minutesAhead }
}

export function getEvacuation(incidentZone, minutesAhead = 0) {
  if (USE_MOCK) return delay(localEvacuation(mockStates[minutesAhead] ?? mockStates[0], incidentZone, minutesAhead))
  const q = new URLSearchParams({ minutes_ahead: String(minutesAhead) })
  if (incidentZone) q.set('incident_zone', incidentZone)
  return get(`/api/evacuation?${q}`).catch(() =>
    getState(minutesAhead).then((s) => localEvacuation(s, incidentZone, minutesAhead)),
  )
}

// GET /api/balance (PROPOSAL, not in the contract yet): the queues now / same tip for all / CrowdWise.
export const getBalance = () => get('/api/balance')

// PROPOSAL: shows that can still be moved + what happens with a moved show or a closed gate.
export const getWhatIfShows = () => get('/api/whatif/shows')
export const getWhatIf = (change) => get(`/api/whatif?${new URLSearchParams(change)}`)

// ---------------------------------------------------------------------------
// Mock-only stand-in for the backend router, so the demo works with no server.
// Same formula as contract section 6. In live mode the server does this.
function mockRoute(from, to, minutesAhead) {
  const zones = Object.fromEntries(zonesMock.map((z) => [z.id, z]))
  if (!zones[from] || !zones[to]) throw new ApiError('unknown_zone', `Zone '${zones[from] ? to : from}' does not exist`)
  const state = mockStates[minutesAhead] ?? mockStates[0]
  const density = Object.fromEntries(state.zones.map((z) => [z.id, z.density]))
  const factor = (id) => {
    const d = density[id] ?? 0
    return 1 + 2 * Math.min(d, 1.2) ** 2 + (d >= 0.8 ? 4 : 0)
  }

  const raw = Array.isArray(graphMock) ? graphMock : graphMock.edges ?? graphMock.links ?? []
  const edges = raw
    .map((e) => ({
      a: e.from ?? e.a ?? e.source ?? e[0],
      b: e.to ?? e.b ?? e.target ?? e[1],
      walk: Number(e.walk_minutes ?? e.weight ?? e[2] ?? 1),
    }))
    .filter((e) => zones[e.a] && zones[e.b])
  if (!edges.length) return routeMock

  const adj = {}
  for (const e of edges) {
    const cost = (e.walk * (factor(e.a) + factor(e.b))) / 2
    ;(adj[e.a] ??= []).push({ to: e.b, walk: e.walk, cost })
    ;(adj[e.b] ??= []).push({ to: e.a, walk: e.walk, cost })
  }

  const dijkstra = (key) => {
    const dist = { [from]: 0 }
    const prev = {}
    const done = new Set()
    while (true) {
      let u = null
      for (const id in dist) if (!done.has(id) && (u === null || dist[id] < dist[u])) u = id
      if (u === null || u === to) break
      done.add(u)
      for (const n of adj[u] ?? []) {
        const nd = dist[u] + n[key]
        if (dist[n.to] === undefined || nd < dist[n.to]) {
          dist[n.to] = nd
          prev[n.to] = u
        }
      }
    }
    if (dist[to] === undefined) return null
    const path = [to]
    while (path[0] !== from) path.unshift(prev[path[0]])
    return path
  }

  if (from === to) {
    const z = zones[from]
    return { from, to, minutes_ahead: minutesAhead, time: state.time, path: [from], points: [[z.x, z.y]],
      coords: [[z.lat, z.lng]], walk_minutes: 0, eta_minutes: 0, avoided: [] }
  }
  const path = dijkstra('cost')
  if (!path) throw new ApiError('no_route', `No route from '${from}' to '${to}'`)
  const shortest = dijkstra('walk') ?? path

  let walk = 0
  let eta = 0
  for (let i = 1; i < path.length; i++) {
    const e = adj[path[i - 1]].find((n) => n.to === path[i])
    walk += e.walk
    eta += e.cost
  }
  return {
    from,
    to,
    minutes_ahead: minutesAhead,
    time: state.time,
    path,
    points: path.map((id) => [zones[id].x, zones[id].y]),
    coords: path.map((id) => [zones[id].lat, zones[id].lng]),
    walk_minutes: Math.round(walk),
    eta_minutes: Math.max(1, Math.round(eta)),
    avoided: shortest.filter((id) => !path.includes(id) && (density[id] ?? 0) >= 0.8),
  }
}

// Mock-only: contract v1.0 mocks have no "queues" yet (v1.1 adds them).
// Same formula as brief section 6: base * popularity(stand) * min(zone density, 1.3).
function withQueues(state) {
  if (state.queues) return state
  const BASE = { food: 14, nightlife: 10, coffee: 8 }
  const density = Object.fromEntries(state.zones.map((z) => [z.id, z.density]))
  const queues = standsMock
    .filter((s) => BASE[s.category] && s.x != null && s.zone_id)
    .map((s) => {
      const popularity = 0.6 + (0.8 * (crc32(s.id) % 1000)) / 999
      const wait = Math.round(BASE[s.category] * popularity * Math.min(density[s.zone_id] ?? 0, 1.3))
      return {
        stand_id: s.id,
        zone_id: s.zone_id,
        category: s.category,
        wait_minutes: wait,
        queue_level: wait < 5 ? 'low' : wait < 12 ? 'medium' : 'high',
      }
    })
  return { ...state, queues }
}

function crc32(str) {
  let c = ~0
  for (const ch of new TextEncoder().encode(str)) {
    c ^= ch
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return (~c) >>> 0
}