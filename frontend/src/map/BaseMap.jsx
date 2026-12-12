import { SVGOverlay } from 'react-leaflet'
import standsFile from '@shared/stands.json'
import zonesFile from '@shared/zones.json'
import { EXTRA_ALLEYS, SIDE_PATHS, WALKWAYS, walkLine } from './paths.js'

// Our own drawn map of NIBIRU + Costinesti, in the style of the official map.
// Same pixel space as the official map (1920 x 1008): every x,y from zones.json /
// stands.json lands in the right place. The canvas is bigger than the official
// image so the town, the beach and the sea are around the festival.
const H = 1008
export const CANVAS = { x0: -900, y0: -700, x1: 2800, y1: 1800 }
const { x0, y0, x1, y1 } = CANVAS
const bounds = [[H - y1, x0], [H - y0, x1]]

const C = {
  grass: '#e4f2d2',
  field: '#dcebc6',
  ground: '#f6efe3', // festival floor (beige)
  plaza: '#efe2cc',
  lawn: '#bfe39f',
  lawnEdge: '#a9d68a',
  alley: '#efdcbb',
  road: '#ffffff',
  roadEdge: '#d9d2c5',
  pink: '#f6b8d4',
  pinkDark: '#e989b8',
  pinkLight: '#fbd9e8',
  purple: '#5b2161',
  letter: '#7b2cf5',
  house: '#ebe4d8',
  houseEdge: '#ddd4c4',
  sand: '#f5e6c4',
  sea: '#bfe3f3',
  seaDeep: '#a9d8ee',
  rail: '#a9a196',
  label: '#b3a998',
  tile: '#ece6e8',
}

// ---------------------------------------------------------------- festival
const FESTIVAL = [
  [775, 215], [1560, 225], [1690, 265], [1765, 320], [1780, 420],
  [1785, 900], [1730, 925], [790, 925], [770, 900],
]

// green areas (traced from the official map)
const LAWNS = [
  'M780,470 L1175,470 L1180,930 L780,930 Z', // the big Planet park lawn (west)
  'M1247,525 L1305,538 Q1324,550 1312,566 L1288,594 L1247,602 Z', // garden left of Piata Nibiru
  'M1345,538 L1374,540 L1376,570 L1372,602 L1362,602 L1335,562 Z',
  'M1325,580 L1350,602 L1300,602 Z',
  'M1305,614 L1360,614 L1392,668 L1262,668 Z',
  'M1425,662 L1488,662 L1500,674 L1418,674 Z', // strip under the Comedy club
]
const ROUNDABOUTS = [[985, 635, 30], [955, 461, 18], [1210, 491, 18], [1290, 608, 14]]

// zone positions come from shared/zones.json, so letters and routes always meet
const ZONE = Object.fromEntries((zonesFile.zones ?? zonesFile).map((z) => [z.id, z]))
// walkways = the same lines the routes follow
const ALLEYS = [...Object.keys(WALKWAYS).map((key) => walkLine(key.split('|'), ZONE)), ...Object.values(SIDE_PATHS), ...EXTRA_ALLEYS]

// a letter that should sit on its building instead of on the zone point
const LETTER_AT = {
  sports_courts: [1208, 412], // P on the padel court
}

// letters of the official map, drawn on the zone points (where routes start and end)
const LETTERS = {
  nibiru_arena: 'A', central_stage: 'B', beer_garden: 'C', comedy_club: 'D', hype_play: 'E', amusement_park: 'F',
  planet_park: 'G', nibiru_square: 'V', roller_rink: 'Q', sports_courts: 'P',
}

// where each letter sits + which zone it opens when tapped (used by MapView)
export const LETTER_SPOTS = [
  ...Object.keys(LETTERS).map((id) => ({ zone: id, at: LETTER_AT[id] ?? [ZONE[id].x, ZONE[id].y] })),
  { zone: 'planet_park', at: [1203, 600] }, // J = zip line, part of Planet park in zones.json
]

// planets of Planet park (x, y, r, base, stripe, ring)
const PLANETS = [
  [905, 624, 30, '#f2a43a', '#d9531e', false],
  [870, 709, 24, '#ece4dc', '#b9a99a', true],
  [985, 736, 26, '#7a2f32', '#b45a54', false],
  [1077, 589, 22, '#f04f97', '#ff9cc8', false],
  [1140, 609, 21, '#c98a3a', '#8a5a2a', false],
  [1055, 544, 17, '#9a5a4a', '#5e3328', false],
  [1012, 591, 12, '#cfe0d6', '#8fb3a5', false],
  [1107, 534, 13, '#f4dd7a', '#e3bd3d', false],
  [1068, 657, 17, '#b8b4f0', '#7e78d8', false],
  [1130, 684, 14, '#3b3fb0', '#6d71e0', false],
]

// ---------------------------------------------------------------- helpers
function rand(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

function along(poly, step) {
  const dots = []
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    const len = Math.hypot(bx - ax, by - ay)
    for (let d = 0; d < len; d += step) dots.push([ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len])
  }
  return dots
}

function nearLine(line, x, y, max) {
  return line.some(([bx, by], i) => {
    if (i === 0) return false
    const [ax, ay] = line[i - 1]
    const [dx, dy] = [bx - ax, by - ay]
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(ax + k * dx - x, ay + k * dy - y) < max
  })
}

// trees = bushy clusters, like on the official map (not round balls)
const TREE_GREENS = ['#86c165', '#9fcd78', '#6fae55', '#a9d488', '#7bb85d']
const TREES = (() => {
  const r = rand(11)
  const out = []
  // a dense band along the fence
  for (const [x, y] of along(FESTIVAL, 22)) {
    if (r() < 0.2) continue
    out.push([x + (r() - 0.5) * 22, y + (r() - 0.5) * 22, 7 + r() * 6])
  }
  // groups inside (x, y, how many, spread)
  const groups = [
    [1200, 345, 8, 30], [1205, 520, 5, 18], [1610, 360, 8, 30], [1640, 470, 6, 25],
    [1590, 600, 6, 25], [1570, 860, 9, 35], [1120, 870, 8, 35], [800, 600, 10, 22],
    [800, 780, 10, 22], [1180, 760, 6, 18], [1410, 760, 6, 18], [1340, 455, 5, 25],
    [1250, 640, 4, 14], [1460, 300, 5, 22], [930, 520, 4, 14], [1150, 900, 6, 25],
  ]
  for (const [gx, gy, n, spread] of groups) {
    for (let i = 0; i < n; i++) out.push([gx + (r() - 0.5) * spread * 2, gy + (r() - 0.5) * spread * 2, 6 + r() * 6])
  }
  return out.filter(([x, y, r]) => !ALLEYS.some((line) => nearLine(line, x, y, r + 11)))
})()

function Tree({ x, y, r, i }) {
  const g = TREE_GREENS
  return (
    <g>
      <ellipse cx={x + r * 0.4} cy={y + r * 0.7} rx={r * 1.3} ry={r * 0.6} fill="#000" opacity=".1" />
      <circle cx={x - r * 0.45} cy={y + r * 0.15} r={r * 0.75} fill={g[i % 5]} />
      <circle cx={x + r * 0.45} cy={y + r * 0.2} r={r * 0.7} fill={g[(i + 2) % 5]} />
      <circle cx={x} cy={y - r * 0.3} r={r * 0.8} fill={g[(i + 1) % 5]} />
      <circle cx={x - r * 0.25} cy={y - r * 0.5} r={r * 0.3} fill="#c4e6a8" opacity=".9" />
    </g>
  )
}

// ---------------------------------------------------------------- one container per stand
// Every stand from stands.json gets its own little container at its x,y.
// Big places (Arena, Central Stage, Hype Play...) are drawn as venues, so they are skipped here.
const STAND_STYLE = {
  food: { body: '#f9c6dc', roof: '#e66aa6' },
  nightlife: { body: '#dcc4f2', roof: '#7b2cf5' },
  coffee: { body: '#efd9bf', roof: '#a66b3a' },
  shopping: { body: '#c9ebe5', roof: '#2f9c8c' },
  beauty: { body: '#f5d2f2', roof: '#c25fc0' },
  activities: { body: '#fbe7ad', roof: '#d9a224' },
  entertainment: { body: '#fbe7ad', roof: '#d9a224' },
  medical: { body: '#ffffff', roof: '#e23d3d' },
  government: { body: '#e6e6ea', roof: '#6b6f80' },
}
const BIG_VENUES = new Set([
  'nibiru_arena', 'nibiru_central_stage', 'hype_play', 'parc_de_distractii', 'the_fool',
  'nibiru_space_theater', 'energy_games_roller_rink', 'basketball_court', 'padel_court', 'padel_court_2',
  'roata_panoramica', 'lidl', 'lidl_tower_1', 'lidl_tower_2', 'medical',
])
const STANDS = (standsFile.stands ?? standsFile).filter(
  (st) => st.x != null && STAND_STYLE[st.category] && !BIG_VENUES.has(st.id),
)

// smaller than real life, so the walking routes have room between them
const CONTAINER_SCALE = 0.7

function Container({ x, y, style, wide }) {
  const w = wide ? 22 : 16
  const h = 11
  return (
    <g transform={`translate(${x} ${y}) scale(${CONTAINER_SCALE}) translate(${-w / 2} ${-h / 2})`}>
      <rect x="1.5" y="2.5" width={w} height={h} rx="2" fill="#000" opacity=".12" />
      <rect width={w} height={h} rx="2" fill={style.body} stroke={style.roof} strokeWidth="1.2" />
      <rect width={w} height="3.5" rx="1.5" fill={style.roof} />
      {/* awning stripes over the serving window */}
      {Array.from({ length: Math.floor(w / 4) }, (_, i) => (
        <rect key={i} x={1 + i * 4} y="3.5" width="2" height="2.5" fill={style.roof} opacity=".55" />
      ))}
      <rect x={w / 2 - 3} y="7" width="6" height="3" rx="1" fill="#fff" opacity=".8" />
    </g>
  )
}

// Costinesti town blocks
const HOUSES = (() => {
  const r = rand(3)
  const out = []
  for (let x = 780; x < 1800; x += 105) {
    for (let y = 1020; y < 1760; y += 95) {
      const onStreet = Math.abs(x + 40 - 1250) < 70 || Math.abs(x + 40 - 950) < 70 || Math.abs(y + 30 - 1260) < 60 || Math.abs(y + 30 - 1520) < 60
      if (onStreet || r() < 0.12) continue
      out.push([x + r() * 12, y + r() * 10, 70 + r() * 20, 50 + r() * 14])
    }
  }
  return out
})()

const pts = (poly) => poly.map(([x, y]) => `${x},${y}`).join(' ')

function Road({ d, w = 26, name, nx, ny, rot = 0 }) {
  return (
    <g>
      <path d={d} fill="none" stroke={C.roadEdge} strokeWidth={w + 6} strokeLinecap="round" />
      <path d={d} fill="none" stroke={C.road} strokeWidth={w} strokeLinecap="round" />
      {name && (
        <text x={nx} y={ny} transform={`rotate(${rot} ${nx} ${ny})`} fontSize="24" fontWeight="700" fill={C.label} letterSpacing="3">
          {name}
        </text>
      )}
    </g>
  )
}

function Letter({ x, y, l, r = 20 }) {
  return (
    <g className="map-letter">
      <circle cx={x} cy={y} r={r} fill={C.letter} stroke="#fff" strokeWidth="4" />
      <text x={x} y={y + r * 0.38} textAnchor="middle" fontSize={r * 1.1} fontWeight="800" fill="#fff">{l}</text>
    </g>
  )
}

// palm seen from above: long thin fronds with a lighter middle line
function Palm({ x, y, s = 1, turn = 0 }) {
  const fronds = [0, 45, 90, 135, 180, 225, 270, 315]
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${s})`}>
      <circle r="13" fill="#3d5a2a" opacity=".15" transform="translate(3 4)" />
      {fronds.map((a, k) => (
        <g key={a} transform={`rotate(${a + (k % 2) * 8})`}>
          <path d="M0,0 Q5,-7 1,-16 Q-4,-8 0,0 Z" fill={k % 2 ? '#5f9a3f' : '#4f8a34'} />
          <path d="M0,0 Q2,-8 1,-15" fill="none" stroke="#9fd07a" strokeWidth="0.8" />
        </g>
      ))}
      <circle r="2.6" fill="#8a6a3c" />
    </g>
  )
}

// big round planter with a palm in it (the two in front of the Arena)
function Planter({ x, y }) {
  return (
    <g>
      <circle cx={x + 2} cy={y + 3} r="24" fill="#000" opacity=".08" />
      <circle cx={x} cy={y} r="23" fill="#cfe9a8" stroke="#8ab85a" strokeWidth="3" />
      <Palm x={x} y={y} s={1.35} turn={10} />
    </g>
  )
}

// ---------------------------------------------------------------- venues
function Arena() {
  return (
    <g>
      <rect x="1237" y="685" width="128" height="160" rx="10" fill={C.plaza} />
      <circle cx="1298" cy="767" r="50" fill="#f3e9da" stroke="#e8d9c2" strokeWidth="3" />
      <path d="M1270,745 q30,-25 55,5 q-25,-10 -40,10 q20,5 30,30 q-35,-5 -45,-45 Z" fill="#e8d9c2" />
      <circle cx="1298" cy="770" r="9" fill="#f2b8d2" />
      {/* VIP boxes */}
      <rect x="1185" y="765" width="40" height="36" rx="5" fill={C.pink} stroke={C.pinkDark} strokeWidth="2" />
      <rect x="1365" y="755" width="32" height="36" rx="5" fill={C.pink} stroke={C.pinkDark} strokeWidth="2" />
      {/* stage: dark wings + pink stage house */}
      <path d="M1172,850 L1235,838 L1355,838 L1410,850 L1410,866 L1355,860 L1235,860 L1172,866 Z" fill={C.purple} />
      <path d="M1240,838 L1270,815 L1325,815 L1352,838 L1352,892 L1240,892 Z" fill={C.pink} stroke={C.pinkDark} strokeWidth="3" />
      <rect x="1265" y="826" width="62" height="7" rx="2" fill={C.purple} />
      <rect x="1250" y="868" width="92" height="20" rx="3" fill={C.pinkLight} />
      {/* plants: two big planters in front + palms on the sides and along the stage */}
      <Planter x={1272} y={712} />
      <Planter x={1322} y={712} />
      {[
        [1198, 735, 1], [1228, 745, 0.85], [1192, 815, 1], [1230, 818, 0.9],
        [1388, 728, 1], [1360, 742, 0.85], [1402, 805, 1], [1362, 815, 0.9],
        [1212, 880, 1.1], [1246, 898, 0.95], [1296, 902, 1], [1346, 898, 0.95], [1382, 880, 1.1],
      ].map(([x, y, sc], i) => (
        <Palm key={i} x={x} y={y} s={sc} turn={i * 17} />
      ))}
    </g>
  )
}

function HypePlay() {
  return (
    <g>
      <rect x="1422" y="690" width="140" height="190" rx="8" fill={C.tile} />
      <circle cx="1445" cy="703" r="16" fill="#e989b8" stroke="#c9578f" strokeWidth="2" />
      <circle cx="1478" cy="698" r="11" fill="#f6b8d4" stroke="#e989b8" strokeWidth="2" />
      <circle cx="1462" cy="730" r="12" fill="#f9cfe2" stroke="#e989b8" strokeWidth="2" />
      <rect x="1485" y="720" width="26" height="22" fill="#5b2161" />
      <rect x="1490" y="725" width="6" height="6" fill="#f6b8d4" /><rect x="1502" y="725" width="6" height="6" fill="#f6b8d4" />
      <rect x="1496" y="731" width="6" height="6" fill="#f6b8d4" />
      <rect x="1522" y="718" width="30" height="80" rx="6" fill="#f9c6dc" stroke="#e989b8" strokeWidth="2" />
      {[760, 772, 784].map((y) => (
        <rect key={y} x="1435" y={y} width="78" height="7" rx="2" fill="#f6b8d4" />
      ))}
      <rect x="1450" y="795" width="64" height="24" rx="12" fill="#2a1030" />
      <text x="1482" y="812" textAnchor="middle" fontSize="14" fontWeight="800" fill="#fff">hype</text>
      <rect x="1435" y="830" width="64" height="14" rx="3" fill="#5b2161" />
      <rect x="1438" y="855" width="50" height="18" rx="3" fill="#f6b8d4" stroke="#e989b8" strokeWidth="2" />
    </g>
  )
}

function CentralStage() {
  return (
    <g transform="rotate(25 1640 300)">
      <rect x="1565" y="275" width="150" height="50" rx="6" fill={C.pink} stroke={C.pinkDark} strokeWidth="3" />
      <rect x="1580" y="285" width="120" height="12" fill={C.purple} />
      <path d="M1585,290 l10,-6 l10,6 l10,-6 l10,6 l10,-6 l10,6 l10,-6 l10,6 l10,-6 l10,6 l10,-6" fill="none" stroke="#f6b8d4" strokeWidth="2" />
      <rect x="1590" y="305" width="100" height="14" rx="3" fill={C.pinkLight} />
    </g>
  )
}

function FoodCorner() {
  return (
    <g>
      {/* toilets block + the wooden decks the containers stand on (the containers themselves come from stands.json) */}
      <rect x="1440" y="292" width="48" height="30" rx="4" fill="#e66aa6" />
      <text x="1464" y="313" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff">WC</text>
      <rect x="1150" y="292" width="285" height="26" rx="6" fill={C.plaza} />
      <path d="M1305,410 Q1360,395 1415,405 L1415,440 Q1360,432 1305,440 Z" fill={C.plaza} />
      <rect x="1240" y="472" width="180" height="40" rx="8" fill={C.plaza} />
    </g>
  )
}

function PiataNibiru() {
  return (
    <g>
      <circle cx={ZONE.nibiru_square.x} cy={ZONE.nibiru_square.y} r="48" fill="#f3e9da" stroke="#e8d9c2" strokeWidth="3" />
      {[0, 45, 90, 135].map((a) => (
        <line key={a} x1="1415" y1="515" x2="1415" y2="595" stroke="#e8d9c2" strokeWidth="2" transform={`rotate(${a} 1415 555)`} />
      ))}
      <circle cx={ZONE.nibiru_square.x} cy={ZONE.nibiru_square.y} r="16" fill="#f9cfe2" />
      {/* Comedy club (D) */}
      <path transform="translate(-4 -6)" d="M1440,660 A40,40 0 0 1 1505,640 L1495,665 A25,25 0 0 0 1452,676 Z" fill={C.pink} stroke={C.pinkDark} strokeWidth="2" />
    </g>
  )
}

function SmallVenues() {
  return (
    <g>
      {/* medical tent */}
      <rect x="765" y="445" width="70" height="66" rx="6" fill="#8e5a95" />
      <path d="M793,478 h14 M800,471 v14" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      {/* beer garden deck with long tables (C) */}
      <rect x="835" y="335" width="95" height="75" rx="6" fill={C.plaza} />
      {[350, 366, 382, 398].map((y) => (
        <rect key={y} x="848" y={y} width="70" height="6" rx="2" fill="#d9c3a0" />
      ))}
      <rect x="790" y="340" width="34" height="34" rx="4" fill="#e66aa6" />
      {/* roller rink (Q) */}
      <circle cx="875" cy="505" r="24" fill="#f2a24a" stroke="#d9791e" strokeWidth="3" />
      {/* sports courts: basketball + padel */}
      <rect x="1120" y="402" width="44" height="32" rx="3" fill="#e8a36a" stroke="#fff" strokeWidth="2" />
      <rect x="1186" y="392" width="44" height="40" rx="3" fill="#3f6fd1" stroke="#fff" strokeWidth="2" />
      <line x1="1208" y1="392" x2="1208" y2="432" stroke="#fff" strokeWidth="2" />
      {/* amusement park (F): ferris wheel, carousel, coaster */}
      <circle cx="1005" cy="262" r="22" fill="none" stroke="#e66aa6" strokeWidth="4" />
      {[0, 45, 90, 135].map((a) => (
        <line key={a} x1="1005" y1="240" x2="1005" y2="284" stroke="#e66aa6" strokeWidth="2" transform={`rotate(${a} 1005 262)`} />
      ))}
      <circle cx="1065" cy="262" r="16" fill="#f6b8d4" stroke="#e66aa6" strokeWidth="3" />
      <rect x="940" y="296" width="55" height="12" rx="4" fill="#e66aa6" transform="rotate(-25 967 302)" />
      <rect x="1030" y="285" width="40" height="22" rx="4" fill={C.pinkLight} stroke={C.pinkDark} strokeWidth="2" />
      {/* J: long strip of pink stalls */}
      <rect x="1188" y="525" width="30" height="150" rx="6" fill={C.pinkLight} stroke={C.pinkDark} strokeWidth="2" />
      {/* Lidl */}
      <rect x="1672" y="400" width="70" height="58" rx="5" fill="#e66aa6" />
      <rect x="1690" y="412" width="34" height="34" rx="3" fill="#1f4fa8" />
      <circle cx="1707" cy="429" r="14" fill="#ffd600" />
      <text x="1707" y="432.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1f4fa8">LIDL</text>
      {/* big carousel in Planet park */}
      <g>
        <ellipse cx="895" cy="902" rx="42" ry="10" fill="#000" opacity=".08" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M890,860 L890,820 A40,40 0 0 1 910,825 Z" fill={i % 2 ? '#f6b8d4' : '#fde3ee'} transform={`rotate(${i * 30} 890 860)`} />
        ))}
        <circle cx="890" cy="860" r="9" fill="#e66aa6" />
      </g>
      <Letter x={1203} y={600} l="J" r={13} />
    </g>
  )
}

function Planet({ x, y, r, base, stripe, ring, i }) {
  return (
    <g>
      <ellipse cx={x + r * 0.3} cy={y + r * 1.05} rx={r * 0.9} ry={r * 0.22} fill="#000" opacity=".1" />
      <clipPath id={`pc-${i}`}>
        <circle cx={x} cy={y} r={r} />
      </clipPath>
      <circle cx={x} cy={y} r={r} fill={base} />
      <g clipPath={`url(#pc-${i})`}>
        {[-0.45, 0, 0.45].map((k) => (
          <path key={k} d={`M${x - r},${y + k * r} q${r * 0.5},${-r * 0.25} ${r},0 t${r},0`} fill="none" stroke={stripe} strokeWidth={r * 0.18} opacity=".8" />
        ))}
        <circle cx={x + r * 0.45} cy={y + r * 0.45} r={r} fill="#000" opacity=".12" />
        <circle cx={x - r * 0.35} cy={y - r * 0.35} r={r * 0.35} fill="#fff" opacity=".35" />
      </g>
      {ring && <ellipse cx={x} cy={y} rx={r * 1.7} ry={r * 0.35} fill="none" stroke="#a89a8c" strokeWidth="3" transform={`rotate(-12 ${x} ${y})`} />}
    </g>
  )
}

// ---------------------------------------------------------------- map
export default function BaseMap() {
  return (
    <SVGOverlay bounds={bounds} attributes={{ viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, preserveAspectRatio: 'none' }}>
      {/* land, fields */}
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={C.grass} />
      <rect x={-850} y={-650} width={760} height={700} rx="40" fill={C.field} />
      <rect x={-850} y={1050} width={760} height={700} rx="40" fill={C.field} />

      {/* beach + Black Sea */}
      <path d={`M1840,${y0} C1860,0 1830,500 1850,1000 C1865,1400 1845,1600 1860,${y1} L${x1},${y1} L${x1},${y0} Z`} fill={C.sand} />
      <path d={`M1905,${y0} C1925,0 1895,500 1915,1000 C1930,1400 1910,1600 1925,${y1} L${x1},${y1} L${x1},${y0} Z`} fill={C.sea} />
      <path d={`M2150,${y0} C2170,300 2140,800 2160,1200 C2170,1500 2150,1700 2160,${y1} L${x1},${y1} L${x1},${y0} Z`} fill={C.seaDeep} />
      {[[2010, 150], [2250, 420], [2050, 700], [2350, 1000], [2080, 1300], [2300, 1550]].map(([x, y], i) => (
        <path key={i} d={`M${x},${y} q20,-14 40,0 t40,0 t40,0`} fill="none" stroke="#fff" strokeWidth="4" opacity=".7" strokeLinecap="round" />
      ))}
      <text x="2420" y="800" transform="rotate(90 2420 800)" fontSize="64" fontWeight="800" fill="#8cc4dc" letterSpacing="14">MAREA NEAGRĂ</text>
      <g transform="translate(1990 880) rotate(-20)">
        <path d="M-50,0 L50,0 L35,22 L-38,22 Z" fill="#7a5a3a" />
        <rect x="-8" y="-40" width="6" height="40" fill="#7a5a3a" />
      </g>

      {/* DN39 + railway + station */}
      <Road d={`M40,${y0} L40,${y1}`} w={34} name="DN 39" nx={70} ny={600} rot={-90} />
      <line x1="735" y1={y0} x2="735" y2={y1} stroke={C.rail} strokeWidth="7" />
      <line x1="735" y1={y0} x2="735" y2={y1} stroke="#fff" strokeWidth="3" strokeDasharray="10 14" />
      <rect x="560" y="960" width="130" height="56" rx="10" fill={C.house} stroke={C.houseEdge} strokeWidth="3" />
      <text x="525" y="1060" fontSize="26" fontWeight="700" fill={C.label} letterSpacing="2">GARA COSTINEȘTI</text>

      {/* streets */}
      <Road d="M735,975 L1850,975" name="STR. HENRI COANDĂ" nx={1300} ny={1012} />
      <Road d="M1822,140 L1822,975" w={20} name="STR. EMIL COSTINESCU" nx={1812} ny={720} rot={-90} />
      <Road d="M1290,975 L1290,1800" w={22} />
      <Road d="M990,975 L990,1800" w={22} />
      <Road d="M735,1290 L1850,1290" w={22} />
      <Road d="M735,1550 L1850,1550" w={22} />
      <Road d="M690,140 L740,140" w={22} />
      <Road d="M100,280 L700,280" w={24} />

      {/* Costinesti town */}
      {HOUSES.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="10" fill={C.house} stroke={C.houseEdge} strokeWidth="2" />
      ))}
      <text x="1080" y="1440" fontSize="72" fontWeight="800" fill={C.label} letterSpacing="18" opacity=".8">COSTINEȘTI</text>

      {/* parking + heliport + camping */}
      <rect x="80" y="20" width="600" height="230" rx="24" fill="#eceae4" stroke="#ddd8cf" strokeWidth="3" />
      {Array.from({ length: 10 }, (_, i) => (
        <line key={i} x1={120 + i * 55} y1="45" x2={120 + i * 55} y2="110" stroke="#fff" strokeWidth="4" />
      ))}
      <circle cx="420" cy="190" r="34" fill="#fff" stroke="#ddd8cf" strokeWidth="3" />
      <text x="420" y="203" textAnchor="middle" fontSize="34" fontWeight="800" fill={C.label}>H</text>
      <text x="110" y="-10" fontSize="26" fontWeight="700" fill={C.label} letterSpacing="3">PARCARE</text>
      <rect x="790" y="25" width="470" height="140" rx="24" fill="#f3eadb" stroke="#e5d8c2" strokeWidth="3" />
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} d={`M${820 + (i % 8) * 55},${70 + Math.floor(i / 8) * 55} l14,-22 l14,22 Z`} fill="#f2a9cb" />
      ))}
      <text x="820" y="10" fontSize="26" fontWeight="700" fill={C.label} letterSpacing="3">CAMPING</text>

      {/* festival floor, lawns, alleys */}
      <polygon points={pts(FESTIVAL)} fill={C.ground} stroke="#e9dcc6" strokeWidth="4" strokeLinejoin="round" />
      {LAWNS.map((d, i) => (
        <path key={i} d={d} fill={C.lawn} stroke={C.lawnEdge} strokeWidth="3" />
      ))}
      {ALLEYS.map((line, i) => (
        <polyline key={i} points={pts(line)} fill="none" stroke={C.alley} strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {ROUNDABOUTS.map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r} fill={C.alley} />
          <circle cx={x} cy={y} r={r * 0.5} fill={C.lawn} />
        </g>
      ))}

      {/* planets, venues */}
      {PLANETS.map(([x, y, r, base, stripe, ring], i) => (
        <Planet key={i} i={i} x={x} y={y} r={r} base={base} stripe={stripe} ring={ring} />
      ))}
      <FoodCorner />
      <PiataNibiru />
      <Arena />
      <HypePlay />
      <CentralStage />
      <SmallVenues />
      {/* the two gates */}
      {[ZONE.entrance_nw, ZONE.entrance_se].map((z) => (
        <g key={z.id}>
          <circle cx={z.x} cy={z.y} r="18" fill="#f0088a" stroke="#fff" strokeWidth="4" />
          <path d={`M${z.x - 8},${z.y} h12 m-5,-5 l5,5 l-5,5 M${z.x + 2},${z.y - 9} h7 v18 h-7`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
        </g>
      ))}

      {/* trees last, so they sit on top like on the official map */}
      {TREES.map(([x, y, r], i) => (
        <Tree key={i} x={x} y={y} r={r} i={i} />
      ))}

      {/* one container per stand (on top of the trees, so none is hidden) */}
      {STANDS.map((st) => (
        <Container key={st.id} x={st.x} y={st.y} style={STAND_STYLE[st.category]} wide={st.category === 'nightlife' || st.category === 'shopping'} />
      ))}

      {/* zone letters on top, exactly where the routes start and end */}
      {Object.entries(LETTERS).map(([id, l]) => (
        <Letter key={id} x={LETTER_AT[id]?.[0] ?? ZONE[id].x} y={LETTER_AT[id]?.[1] ?? ZONE[id].y} l={l} r={15} />
      ))}
    </SVGOverlay>
  )
}