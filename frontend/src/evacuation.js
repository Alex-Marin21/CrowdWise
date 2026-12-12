// Emergency evacuation plan: JavaScript copy of Vlad's prediction/evacuation.py
// (same model, same numbers), so the demo works without the server.
// In live mode the server answers GET /api/evacuation with the same JSON.
//   time = walking time to the gate + waiting time at the gate (people / gate flow).
//   Biggest crowds choose first, each one the gate where it gets out fastest.
export const GATES = ['entrance_nw', 'entrance_se']
const OUTSIDE = new Set(['camping', 'parking_bus'])
const GATE_WIDTH_M = { entrance_nw: 15, entrance_se: 15 }
const FLOW_PER_M_PER_MIN = 82
const TARGET_MINUTES = 10
const CROWD_SLOWDOWN = 0.5

const gateFlow = (gate) => GATE_WIDTH_M[gate] * FLOW_PER_M_PER_MIN
const round1 = (x) => Math.round(x * 10) / 10

function graph(zones, edges, counts) {
  const g = Object.fromEntries(Object.keys(zones).map((z) => [z, []]))
  for (const { from: a, to: b, walk_minutes } of edges) {
    const dens = Math.max((counts[a] ?? 0) / zones[a].capacity, (counts[b] ?? 0) / zones[b].capacity)
    const w = walk_minutes * (1 + CROWD_SLOWDOWN * Math.min(dens, 1.2))
    g[a].push([b, w])
    g[b].push([a, w])
  }
  return g
}

// walk time from every zone to `gate`, never passing THROUGH a blocked zone
function dijkstraFrom(gate, g, blocked) {
  const dist = { [gate]: 0 }
  const nxt = { [gate]: null }
  const todo = new Set([gate])
  while (todo.size) {
    let u = null
    for (const z of todo) if (u === null || dist[z] < dist[u]) u = z
    todo.delete(u)
    if (blocked.has(u) && u !== gate) continue
    for (const [v, w] of g[u]) {
      if (OUTSIDE.has(v)) continue
      if (dist[u] + w < (dist[v] ?? Infinity)) {
        dist[v] = dist[u] + w
        nxt[v] = u
        todo.add(v)
      }
    }
  }
  return { dist, nxt }
}

function pathOf(zone, nxt) {
  const p = [zone]
  while (nxt[p.at(-1)] != null) p.push(nxt[p.at(-1)])
  return p
}

/** zoneList: zones.json array, edges: graph.json edges, counts: {zone_id: people} */
export function evacuationPlan(zoneList, edges, counts, incidentZone = null) {
  const zones = Object.fromEntries(zoneList.map((z) => [z.id, z]))
  const blocked = new Set(incidentZone && !GATES.includes(incidentZone) ? [incidentZone] : [])
  const openGates = GATES.filter((gt) => gt !== incidentZone)
  const g = graph(zones, edges, counts)
  const routes = Object.fromEntries(openGates.map((gt) => [gt, dijkstraFrom(gt, g, blocked)]))

  const load = Object.fromEntries(openGates.map((gt) => [gt, 0]))
  const firstArrival = Object.fromEntries(openGates.map((gt) => [gt, Infinity]))
  const assigned = {}
  const todo = Object.keys(zones)
    .filter((z) => !OUTSIDE.has(z) && (counts[z] ?? 0) > 0)
    .sort((a, b) => counts[b] - counts[a])
  for (const z of todo) {
    const n = counts[z]
    let best = null
    for (const gt of openGates) {
      const walk = routes[gt].dist[z]
      if (walk == null) continue
      const start = Math.min(firstArrival[gt], walk)
      const finish = Math.max(start + (load[gt] + n) / gateFlow(gt), walk)
      if (!best || finish < best[0]) best = [finish, gt, walk]
    }
    if (!best) {
      assigned[z] = null
      continue
    }
    const [, gt, walk] = best
    load[gt] += n
    firstArrival[gt] = Math.min(firstArrival[gt], walk)
    assigned[z] = [gt, walk]
  }

  const gateClear = {}
  for (const gt of openGates) {
    gateClear[gt] = load[gt] ? firstArrival[gt] + load[gt] / gateFlow(gt) : 0
    const walks = Object.values(assigned).filter((a) => a && a[0] === gt).map((a) => a[1])
    if (walks.length) gateClear[gt] = Math.max(gateClear[gt], ...walks)
  }

  const totalPeople = todo.reduce((s, z) => s + counts[z], 0)
  const totalMinutes = round1(Math.max(0, ...Object.values(gateClear)))
  return {
    incident_zone: incidentZone,
    total_people: totalPeople,
    total_minutes: totalMinutes,
    target_minutes: TARGET_MINUTES,
    risk: totalMinutes > TARGET_MINUTES ? 'high' : 'ok',
    gates: openGates.map((gt) => ({
      gate: gt,
      people: load[gt],
      share: totalPeople ? Math.round((load[gt] / totalPeople) * 100) / 100 : 0,
      flow_per_min: Math.round(gateFlow(gt)),
      clear_minutes: round1(gateClear[gt]),
    })),
    cut_off: Object.keys(assigned).filter((z) => assigned[z] === null),
    zones: todo.map((z) => {
      const a = assigned[z]
      if (!a) return { zone_id: z, people: counts[z], gate: null, path: [], walk_minutes: null, evacuation_minutes: null }
      const [gt, walk] = a
      return {
        zone_id: z,
        people: counts[z],
        gate: gt,
        path: pathOf(z, routes[gt].nxt),
        walk_minutes: round1(walk),
        evacuation_minutes: round1(gateClear[gt]),
      }
    }),
  }
}