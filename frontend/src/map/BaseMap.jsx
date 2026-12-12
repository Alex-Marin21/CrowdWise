import { SVGOverlay } from 'react-leaflet'
import graph from '@shared/graph.json'

// Our own drawn base map (Figma v2 style), in the SAME pixel space as the
// official map (1920 x 1008), so every x,y from zones.json / stands.json fits.
const W = 1920
const H = 1008
const bounds = [[0, 0], [H, W]]

const COLORS = {
  outside: '#e4f2d2', // grass around the festival
  ground: '#f6efe3', // festival floor (beige)
  lawn: '#cfe9b9',
  lawnEdge: '#b9dda0',
  path: '#ffffff',
  pathEdge: '#ece2d2',
  tree: '#8fd07a',
  treeDark: '#6fbf5c',
  building: '#f9cfe2',
  buildingEdge: '#f2a9cb',
  sea: '#bfe3f3',
  rail: '#b9b2a6',
}

// festival fence (traced from the official map)
const FESTIVAL = [
  [770, 200], [1500, 195], [1660, 240], [1760, 300], [1800, 420],
  [1800, 900], [1745, 935], [790, 935], [765, 905],
]

// green areas inside the festival
const LAWNS = [
  'M790,480 L1165,470 Q1185,700 1170,930 L795,930 Z', // Planet park (big lawn, bottom-left)
  'M1245,520 Q1300,500 1370,525 L1375,650 Q1310,672 1250,650 Z', // lawn next to Piata Nibiru
  'M1450,300 Q1500,285 1540,310 L1535,380 Q1490,395 1452,378 Z', // garden near Central Stage
  'M960,420 Q1010,405 1060,425 L1055,470 Q1005,482 962,468 Z', // small lawn near Beer Garden
]

// pink buildings / stages (x, y, w, h, radius)
const BUILDINGS = [
  [1225, 860, 130, 34, 10], // Nibiru Arena stage (A)
  [1575, 282, 80, 34, 10], // Central Stage (B)
  [850, 325, 60, 28, 8], // Beer Garden bar (C)
  [1478, 768, 70, 40, 10], // Hype Play (E)
  [1705, 395, 44, 36, 8], // Lidl
  [1010, 245, 50, 28, 8], // Amusement park rides (F)
]

// "planets" in Planet park, like on the official map
const PLANETS = [
  [880, 610, 34, '#f4c27a'], [1000, 560, 28, '#e7a3c8'], [1100, 640, 30, '#c9b3f0'],
  [940, 740, 36, '#f3a6a6'], [1060, 800, 26, '#a9d6f0'], [860, 860, 30, '#f1d48a'],
]

// trees along the fence: one dot every `step` px
function treesAlong(poly, step = 46) {
  const dots = []
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    const len = Math.hypot(x2 - x1, y2 - y1)
    for (let d = 0; d < len; d += step) dots.push([x1 + ((x2 - x1) * d) / len, y1 + ((y2 - y1) * d) / len])
  }
  return dots
}
const TREES = treesAlong(FESTIVAL)

const pts = (poly) => poly.map(([x, y]) => `${x},${y}`).join(' ')

export default function BaseMap({ zones }) {
  const byId = Object.fromEntries(zones.map((z) => [z.id, z]))
  const edges = (graph.edges ?? graph).filter((e) => byId[e.from] && byId[e.to])

  return (
    <SVGOverlay bounds={bounds} attributes={{ viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }}>
      {/* outside: grass, sea, railway, parking, camping */}
      <rect x="0" y="0" width={W} height={H} fill={COLORS.outside} />
      <rect x="1835" y="0" width="85" height={H} fill={COLORS.sea} />
      <line x1="735" y1="0" x2="735" y2={H} stroke={COLORS.rail} strokeWidth="6" strokeDasharray="14 10" />
      <rect x="80" y="20" width="600" height="230" rx="24" fill="#eceae4" />
      <rect x="790" y="25" width="470" height="140" rx="24" fill="#f3eadb" />

      {/* festival floor */}
      <polygon points={pts(FESTIVAL)} fill={COLORS.ground} stroke={COLORS.lawnEdge} strokeWidth="6" strokeLinejoin="round" />

      {/* lawns + planets */}
      {LAWNS.map((d, i) => (
        <path key={i} d={d} fill={COLORS.lawn} stroke={COLORS.lawnEdge} strokeWidth="4" />
      ))}
      {PLANETS.map(([x, y, r, c], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={c} opacity="0.75" />
      ))}

      {/* white alleys = walkable links between zones (shared/graph.json) */}
      <g strokeLinecap="round">
        {edges.map((e, i) => (
          <line key={`e${i}`} x1={byId[e.from].x} y1={byId[e.from].y} x2={byId[e.to].x} y2={byId[e.to].y}
            stroke={COLORS.pathEdge} strokeWidth="26" />
        ))}
        {edges.map((e, i) => (
          <line key={`p${i}`} x1={byId[e.from].x} y1={byId[e.from].y} x2={byId[e.to].x} y2={byId[e.to].y}
            stroke={COLORS.path} strokeWidth="18" />
        ))}
      </g>
      {/* small squares where alleys meet */}
      {zones.filter((z) => z.type !== 'outside').map((z) => (
        <circle key={z.id} cx={z.x} cy={z.y} r="20" fill={COLORS.path} />
      ))}

      {/* buildings / stages */}
      {BUILDINGS.map(([x, y, w, h, r], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx={r} fill={COLORS.building} stroke={COLORS.buildingEdge} strokeWidth="3" />
      ))}

      {/* trees on the fence */}
      {TREES.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 12 : 9} fill={i % 2 ? COLORS.tree : COLORS.treeDark} />
      ))}
    </SVGOverlay>
  )
}
