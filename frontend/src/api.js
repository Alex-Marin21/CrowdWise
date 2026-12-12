// The ONLY place in the app that talks to the server (see shared/contract.md).
// Flip USE_MOCK to false when Alex's FastAPI runs on localhost:8000.
import zonesData from '@shared/zones.json'
import standsData from '@shared/stands.json'
import graphMock from '@shared/graph.json'
import state0 from '@shared/mock_state_0.json'
import state15 from '@shared/mock_state_15.json'
import state30 from '@shared/mock_state_30.json'
import state60 from '@shared/mock_state_60.json'
import routeMock from '@shared/mock_route.json'

const zonesMock = Array.isArray(zonesData) ? zonesData : zonesData.zones
const standsMock = Array.isArray(standsData) ? standsData : standsData.stands

export const USE_MOCK = true
export const API_BASE = 'http://localhost:8000'
export const MINUTES_AHEAD = [0, 15, 30, 60]

export class ApiError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

async function get(path) {
  let res
  try {
    res = await fetch(API_BASE + path)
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

const mockStates = { 0: state0, 15: state15, 30: state30, 60: state60 }
const delay = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60))

export function getZones() {
  return USE_MOCK ? delay(zonesMock) : get('/api/zones')
}

export function getStands(zoneId) {
  if (USE_MOCK) return delay(zoneId ? standsMock.filter((s) => s.zone_id === zoneId) : standsMock)
  return get('/api/stands' + (zoneId ? `?zone_id=${encodeURIComponent(zoneId)}` : ''))
}

export function getState(minutesAhead = 0) {
  if (USE_MOCK) return delay(mockStates[minutesAhead] ?? state0)
  return get(`/api/state?minutes_ahead=${minutesAhead}`)
}

export function getRoute(from, to, minutesAhead = 0) {
  if (USE_MOCK) return delay(mockRoute(from, to, minutesAhead))
  const q = new URLSearchParams({ from, to, minutes_ahead: String(minutesAhead) })
  return get(`/api/route?${q}`)
}

// ---------------------------------------------------------------------------
// Mock-only stand-in for the backend router, so the demo works with no server.
// Same formula as contract section 6. In live mode the server does this.
function mockRoute(from, to, minutesAhead) {
  const zones = Object.fromEntries(zonesMock.map((z) => [z.id, z]))
  if (!zones[from] || !zones[to]) throw new ApiError('unknown_zone', `Zone '${zones[from] ? to : from}' does not exist`)
  const state = mockStates[minutesAhead] ?? state0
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

  const path = from === to ? [from] : dijkstra('cost')
  if (!path) throw new ApiError('no_route', `No route from '${from}' to '${to}'`)
  const shortest = from === to ? [from] : dijkstra('walk') ?? path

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
