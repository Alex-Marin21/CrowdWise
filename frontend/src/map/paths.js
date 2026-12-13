// Walkways between zones, traced on the official map (px, 1920 x 1008).
// Drawing only: costs and the chosen route come from the server (shared/graph.json).
// Key = 'a|b' for every edge of graph.json; value = the bends between a and b.
export const WALKWAYS = {
  'parking_bus|entrance_nw': [[420, 135], [520, 230], [600, 262], [740, 262], [785, 234]],
  'camping|entrance_nw': [[806, 90], [785, 190]], // between the two rows of tents
  'entrance_nw|beer_garden': [[800, 262], [895, 268], [907, 315], [885, 332]],
  'entrance_nw|amusement_park': [[800, 262], [895, 268], [925, 320], [985, 342], [1003, 305]],
  'beer_garden|amusement_park': [[885, 332], [907, 315], [925, 320], [985, 342], [1003, 305]],
  'beer_garden|medical': [[885, 416], [848, 430]],
  'beer_garden|roller_rink': [[885, 416], [848, 430], [852, 460]],
  'medical|roller_rink': [[852, 460]],
  'roller_rink|planet_park': [[885, 461], [955, 461], [958, 510], [968, 575], [985, 635]],
  'amusement_park|sports_courts': [[1003, 305], [1010, 342], [1128, 345], [1128, 391], [1180, 391]],
  'sports_courts|food_court': [[1180, 391], [1240, 391], [1243, 462], [1330, 462]],
  'sports_courts|planet_park': [[1180, 433], [1136, 435], [1147, 467], [1174, 500], [1165, 537], [1109, 580], [1106, 610], [1085, 621]], // between two planets
  'planet_park|nibiru_arena': [[985, 635], [1012, 668], [1050, 703], [1100, 728], [1165, 745], [1235, 750]],
  'food_court|nibiru_square': [[1330, 462], [1428, 464], [1428, 508]],
  'food_court|central_stage': [[1330, 462], [1428, 464], [1424, 378], [1500, 370], [1565, 362]],
  'nibiru_square|comedy_club': [[1392, 585], [1385, 612], [1408, 668]], // the stage is open to the south
  'nibiru_square|fashion_street': [[1428, 508], [1480, 525], [1487, 562], [1570, 563], [1606, 572]],
  'nibiru_square|nibiru_arena': [[1392, 585], [1385, 612], [1412, 680], [1298, 683]],
  'central_stage|fashion_street': [[1578, 395], [1575, 482], [1622, 480]],
  'fashion_street|hype_play': [[1606, 572], [1600, 640], [1580, 682], [1512, 682]],
  'fashion_street|entrance_se': [[1606, 572], [1600, 640], [1590, 790], [1572, 840], [1575, 876], [1690, 876]],
  'comedy_club|hype_play': [[1470, 682], [1512, 682]],
  'comedy_club|nibiru_arena': [[1470, 682], [1298, 683]],
  'hype_play|nibiru_arena': [[1512, 682], [1298, 683]],
  'hype_play|entrance_se': [[1515, 820], [1560, 845], [1575, 876], [1690, 876]],
  'nibiru_arena|entrance_se': [[1298, 683], [1580, 682], [1590, 790], [1572, 840], [1575, 876], [1690, 876]],
}

// Alleys that are on the official map but are not a link between two zones in graph.json.
// Drawn on the map and used for the last bit to a stand (never by the server).
export const EXTRA_ALLEYS = [
  [[955, 461], [1050, 463], [1136, 460], [1136, 435]], // along the top of the big lawn, under the courts
  [[1128, 345], [1240, 346], [1290, 347], [1424, 378]], // north promenade, in front of the top row of containers
  [[1240, 391], [1240, 346]], // from the courts up to the north promenade
  [[1243, 462], [1238, 545], [1238, 618], [1250, 683], [1298, 683]], // along the pink strip (J): food corner down to the Arena alley
]

// Side paths to places that are far from the walkways (stand id -> path, ends at the door).
export const SIDE_PATHS = {
  lidl: [[1578, 395], [1640, 398], [1662, 420]],
}

// Zones whose point is inside a building or a fence: the walk starts and ends at the door.
const DOORS = {
  medical: [843, 455],
  roller_rink: [868, 471],
  comedy_club: [1470, 668],
}
const zonePoint = (id, zoneById) => DOORS[id] ?? [zoneById[id].x, zoneById[id].y]

// Bends from a to b, in walking order (the keys are undirected).
const bends = (a, b) => WALKWAYS[`${a}|${b}`] ?? [...(WALKWAYS[`${b}|${a}`] ?? [])].reverse()

// The line to draw for a route: every zone of the path + the bends between them.
export function walkLine(path, zoneById) {
  const line = []
  path.forEach((id, i) => {
    if (i > 0) line.push(...bends(path[i - 1], id))
    if (zoneById[id]) line.push(zonePoint(id, zoneById))
  })
  // only passing by a zone: drop the detour in and out (a, b, a -> a)
  for (let i = 1; i < line.length - 1; i++) {
    if (String(line[i - 1]) === String(line[i + 1])) {
      line.splice(i, 2)
      i = Math.max(0, i - 2)
    }
  }
  return line
}

// ---------------------------------------------------------------- last bit to a stand
// All walkways as one network (bends + zone points), so the last bit from the
// last zone to the stand also walks on the alleys instead of cutting across.
const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

function walkwayNetwork(zoneById) {
  const adj = {}
  const pos = {}
  const segments = []
  const link = (a, b) => {
    const [ka, kb] = [key(a), key(b)]
    if (ka === kb) return
    pos[ka] = a
    pos[kb] = b
    ;(adj[ka] ??= []).push([kb, dist(a, b)])
    ;(adj[kb] ??= []).push([ka, dist(a, b)])
    segments.push([a, b])
  }
  for (const k of Object.keys(WALKWAYS)) {
    const [a, b] = k.split('|')
    if (!zoneById[a] || !zoneById[b]) continue
    const line = [zonePoint(a, zoneById), ...WALKWAYS[k], zonePoint(b, zoneById)]
    for (let i = 1; i < line.length; i++) link(line[i - 1], line[i])
  }
  for (const line of EXTRA_ALLEYS) for (let i = 1; i < line.length; i++) link(line[i - 1], line[i])
  return { adj, pos, segments }
}

function closestOnSegment(p, [a, b]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return [a[0] + k * dx, a[1] + k * dy]
}

// Open squares: you can walk straight across them, up to this many px from the middle.
const OPEN_SQUARES = { nibiru_square: 60 }

// A stand among other containers: the route stops on the alley in front of it
// (like Google Maps stops in front of the building) instead of cutting through
// the containers around it. The containers of the 3D model start 4 px from the alley.

// Route to a stand. If the stand is right next to the route line, stop there;
// otherwise keep walking on the alleys from the last zone to the alley point
// closest to the stand, and stop there.
export function endAtStand(line, stand, zoneById) {
  const side = SIDE_PATHS[stand.id]
  const [target, ...rest] = side ?? [[stand.x, stand.y]]
  const door = side ?? [] // from the alley: the side path (Lidl...)

    // 0) open squares (no alleys, you just walk across): straight from the middle of the square
  const square = zoneById?.[stand.zone_id]
  if (square && OPEN_SQUARES[stand.zone_id] && dist([square.x, square.y], target) <= OPEN_SQUARES[stand.zone_id]) {
    const i = line.findIndex((p) => p[0] === square.x && p[1] === square.y)
    if (i >= 0) return [...line.slice(0, i + 1), target, ...rest]
  }

  // 1) closest point on the route line itself
  let best = { dist: Infinity, i: 0, p: line[0] }
  for (let i = 1; i < line.length; i++) {
    const p = closestOnSegment(target, [line[i - 1], line[i]])
    const d = dist(p, target)
    if (d < best.dist) best = { dist: d, i, p }
  }
  if (best.dist < 30 || !zoneById) return [...line.slice(0, best.i), best.p, ...door]

  // 2) walk on the alleys: leave the route at whichever point makes the whole walk shortest
  const { adj, pos, segments } = walkwayNetwork(zoneById)
  let att = null
  for (const seg of segments) {
    const p = closestOnSegment(target, seg)
    const d = dist(p, target)
    if (!att || d < att.d) att = { d, p, seg }
  }
  const tmp = 'stand'
  const [ka, kb] = [key(att.seg[0]), key(att.seg[1])]
  pos[tmp] = att.p
  adj[tmp] = [[ka, dist(att.p, att.seg[0])], [kb, dist(att.p, att.seg[1])]]
  adj[ka].push([tmp, dist(att.p, att.seg[0])])
  adj[kb].push([tmp, dist(att.p, att.seg[1])])

  // distances from the stand's alley point to every alley point
  const d = { [tmp]: 0 }
  const next = {} // next step towards the stand
  const done = new Set()
  while (true) {
    let u = null
    for (const id in d) if (!done.has(id) && (u === null || d[id] < d[u])) u = id
    if (u === null) break
    done.add(u)
    for (const [v, w] of adj[u] ?? []) {
      if (d[v] === undefined || d[u] + w < d[v]) {
        d[v] = d[u] + w
        next[v] = u
      }
    }
  }

  // best place to leave the route = walked so far + walk from there to the stand
  let walked = 0
  let leave = null
  line.forEach((p, i) => {
    if (i > 0) walked += dist(line[i - 1], p)
    const k = key(p)
    if (d[k] !== undefined && (!leave || walked + d[k] < leave.total)) leave = { i, k, total: walked + d[k] }
  })
  if (!leave) return [...line.slice(0, best.i), best.p, ...door]

  const walk = []
  for (let k = next[leave.k]; k && k !== tmp; k = next[k]) walk.push(pos[k])
  return [...line.slice(0, leave.i + 1), ...walk, att.p, ...door]
}

// ---------------------------------------------------------------- walking along a line
export const lineLength = (line) => line.reduce((sum, p, i) => (i ? sum + dist(line[i - 1], p) : 0), 0)

// The point after walking `walked` px along the line (stops at both ends).
export function pointAt(line, walked) {
  let left = Math.max(0, walked)
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const d = dist(a, b)
    if (d > 0 && left <= d) return [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d]
    left -= d
  }
  return line[line.length - 1]
}

// Walking direction in degrees (0 = up on the map, 90 = right). Looks a bit ahead,
// so the camera starts to turn just before the corner and ignores tiny bends.
export function headingAt(line, walked) {
  const at = Math.min(walked, lineLength(line))
  const [a, b] = [pointAt(line, at - 6), pointAt(line, at + 18)]
  return (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI
}

export const shortAngle = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180

const WALK_SPEED = 24 // map px per second = walking x10, like the replay clock
const TURN_SECONDS = 0.3 // how fast the camera catches up with a turn

export const startWalk = (line) => ({ line, walked: 0, heading: headingAt(line, 0) })

// One frame of the simulated walk (no GPS in the demo). `moving` false = only finish turning.
export function stepWalk(w, dt, moving) {
  if (moving) w.walked = Math.min(lineLength(w.line), w.walked + WALK_SPEED * dt)
  w.heading += shortAngle(headingAt(w.line, w.walked) - w.heading) * (1 - Math.exp(-dt / TURN_SECONDS))
}

// ---------------------------------------------------------------- fountains
// Zones whose point is a fountain / monument you walk AROUND, not through (radius in px).
export const FOUNTAINS = { nibiru_square: 54 }

/**
 * Bends the route line around the fountains: where the line goes through a fountain
 * center, walk on a small circle around it (shortest side) instead.
 */
export function aroundFountains(line, zoneById) {
  if (!line || line.length < 2 || !zoneById) return line
  const centers = Object.entries(FOUNTAINS)
    .filter(([id]) => zoneById[id])
    .map(([id, r]) => ({ c: [zoneById[id].x, zoneById[id].y], r }))
  // alley bends that fall inside a fountain's circle are skipped (except start and end)
  const inside = (p) => centers.some(({ c, r }) => {
    const d = Math.hypot(p[0] - c[0], p[1] - c[1])
    return d > 1 && d < r
  })
  line = line.filter((p, i) => i === 0 || i === line.length - 1 || !inside(p))
  const out = []
  line.forEach((p, i) => {
    const f = centers.find(({ c }) => Math.abs(c[0] - p[0]) < 1 && Math.abs(c[1] - p[1]) < 1)
    if (!f) return out.push(p)
    const { c, r } = f
    const angleTo = (q) => Math.atan2(q[1] - c[1], q[0] - c[0])
    const onRing = (a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]
    const prev = out[out.length - 1]
    const next = line[i + 1]
    if (!prev && !next) return out.push(p)
    if (!prev) return out.push(onRing(angleTo(next))) // starts at the fountain: start on its edge
    if (!next) return out.push(onRing(angleTo(prev))) // ends at the fountain: stop on its edge
    const a1 = angleTo(next)
    const turnTo = (a0) => {
      let turn = a1 - a0
      while (turn > Math.PI) turn -= 2 * Math.PI
      while (turn < -Math.PI) turn += 2 * Math.PI
      return turn
    }
    // where to step onto the circle: try the last few points before it, keep the shortest walk
    const first = Math.max(0, out.length - 3)
    let best = null
    let walked = 0
    for (let k = first; k < out.length; k++) {
      if (k > first) walked += Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1])
      // not from far away: that shortcut would cut through the containers around the square
      if (k < out.length - 1 && Math.hypot(out[k][0] - c[0], out[k][1] - c[1]) > 2 * r) continue
      const a0 = angleTo(out[k])
      const cost = walked + Math.abs(Math.hypot(out[k][0] - c[0], out[k][1] - c[1]) - r) + Math.abs(turnTo(a0)) * r
      if (!best || cost < best.cost) best = { k, a0, cost }
    }
    out.length = best.k + 1
    const turn = turnTo(best.a0)
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 9))) // a point every 20°
    for (let k = 0; k <= steps; k++) out.push(onRing(best.a0 + (turn * k) / steps))
  })
  return out
}