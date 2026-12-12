import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Info, X } from 'lucide-react'

// "What does the map show?": a small ⓘ button on the map that opens the legend.
// Every sample is drawn with the same CSS classes as the real thing on the map.
// Texts: legend.* keys in ro.json / en.json (English defaults below until they are added).
const DEFAULT_TEXT = {
  'legend.title': 'Map legend',
  'legend.crowd': 'Crowd in a zone',
  'legend.crowd_low': 'Quiet (on the map: no glow)',
  'legend.crowd_medium': 'Busy',
  'legend.crowd_high': 'Full',
  'legend.queue': 'Queue at a stand (minutes)',
  'legend.queue_low': 'under 5 min',
  'legend.queue_medium': '5–9 min',
  'legend.queue_high': '10+ min',
  'legend.queue_none': 'no queue estimate (shops, info…)',
  'legend.you': 'You',
  'legend.route': 'Route',
  'legend.route_preview': 'Suggested route (tap "Take me there")',
  'legend.route_nav': 'Navigation in progress',
  'legend.destination': 'Your destination',
  'legend.avoided': 'Full zone the route goes around',
  'legend.letters': 'Zone letter on the official map, tap to open it',
  'legend.evacuation': 'Evacuation (started by the organizers)',
  'legend.evac_incident': 'Incident: keep away',
  'legend.evac_exit': 'Exit gate: how many people go there, when it is clear',
  'legend.evac_path': 'Your way out',
  'legend.places': 'Places (one container per stand)',
  'legend.place_food': 'Food & restaurants',
  'legend.place_nightlife': 'Bars & nightlife',
  'legend.place_coffee': 'Coffee',
  'legend.place_shopping': 'Shops',
  'legend.place_beauty': 'Beauty',
  'legend.place_fun': 'Activities & games',
  'legend.place_info': 'Info & services (Help Desk, police…)',
  'legend.place_medical': 'Medical point',
  'legend.place_wc': 'Toilets',
  'legend.place_stage': 'Stages and big venues (Arena, Central Stage, Hype Play…)',
  'legend.place_gate': 'Festival entrances (NW and SE gates)',
  'legend.rain': 'Blue tint + drops: it is raining (now or in the prediction)',
}

// same colors as the containers in BaseMap.jsx (STAND_STYLE)
const PLACES = [
  ['food', { body: '#f9c6dc', roof: '#e66aa6' }],
  ['nightlife', { body: '#dcc4f2', roof: '#7b2cf5' }],
  ['coffee', { body: '#efd9bf', roof: '#a66b3a' }],
  ['shopping', { body: '#c9ebe5', roof: '#2f9c8c' }],
  ['beauty', { body: '#f5d2f2', roof: '#c25fc0' }],
  ['fun', { body: '#fbe7ad', roof: '#d9a224' }],
  ['info', { body: '#e6e6ea', roof: '#6b6f80' }],
]
const Box = ({ body, roof }) => (
  <svg width="34" height="22" viewBox="0 0 22 14" aria-hidden="true">
    <rect x="1.5" y="2.5" width="20" height="11" rx="2" fill="#000" opacity=".12" />
    <rect width="20" height="11" rx="2" fill={body} stroke={roof} strokeWidth="1.2" />
    <rect width="20" height="3.5" rx="1.5" fill={roof} />
    {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={1 + i * 4} y="3.5" width="2" height="2.5" fill={roof} opacity=".55" />)}
    <rect x="7" y="7" width="6" height="3" rx="1" fill="#fff" opacity=".8" />
  </svg>
)
const Tag = ({ bg, color = '#fff', children }) => <span className="legend-tag" style={{ background: bg, color }}>{children}</span>

const Line = ({ color, dash, width = 5 }) => (
  <svg width="44" height="14" viewBox="0 0 44 14" aria-hidden="true">
    <line x1="4" y1="7" x2="40" y2="7" stroke="#fff" strokeWidth={width + 5} strokeLinecap="round" />
    <line x1="4" y1="7" x2="40" y2="7" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash} />
  </svg>
)
const Blob = ({ color, faint }) => <span className="legend-blob" style={{ opacity: faint ? 0.35 : 1, background: `radial-gradient(circle, ${color} 0%, ${color}88 55%, transparent 72%)` }} />
const Badge = ({ lvl, children }) => <span className={`stand-pin legend-sample`}><span className={`badge lvl-${lvl}`}>{children}</span></span>

const Row = ({ icon, label }) => (
  <li className="legend-row">
    <span className="legend-icon">{icon}</span>
    <span>{label}</span>
  </li>
)

export default function MapLegend({ t }) {
  const [open, setOpen] = useState(false)
  const text = (k) => {
    const v = t?.(k)
    return v && v !== k ? v : DEFAULT_TEXT[k]
  }

  return (
    <>
      <button className="map-legend-btn" onClick={() => setOpen(true)} aria-label={text('legend.title')}>
        <Info size={20} />
      </button>
      {/* outside the map, so it opens over the search bar and the menu button */}
      {open && createPortal(
        <div className="map-legend-back" onClick={() => setOpen(false)}>
          <div className="map-legend" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={text('legend.title')}>
            <div className="legend-head">
              <h2>{text('legend.title')}</h2>
              <button onClick={() => setOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <h3>{text('legend.places')}</h3>
            <ul>
              {PLACES.map(([id, style]) => (
                <Row key={id} icon={<Box {...style} />} label={text(`legend.place_${id}`)} />
              ))}
              <Row icon={<Tag bg="#8e5a95">+</Tag>} label={text('legend.place_medical')} />
              <Row icon={<Tag bg="#e66aa6">WC</Tag>} label={text('legend.place_wc')} />
              <Row icon={<Tag bg="#f9c6dc" color="#b81466">★</Tag>} label={text('legend.place_stage')} />
              <Row icon={<Tag bg="#1f1f1f">⇥</Tag>} label={text('legend.place_gate')} />
            </ul>

            <h3>{text('legend.crowd')}</h3>
            <ul>
              <Row icon={<Blob color="#22c55e" faint />} label={text('legend.crowd_low')} />
              <Row icon={<Blob color="#f59e0b" />} label={text('legend.crowd_medium')} />
              <Row icon={<Blob color="#ef4444" />} label={text('legend.crowd_high')} />
            </ul>

            <h3>{text('legend.queue')}</h3>
            <ul>
              <Row icon={<Badge lvl="low">3</Badge>} label={text('legend.queue_low')} />
              <Row icon={<Badge lvl="medium">7</Badge>} label={text('legend.queue_medium')} />
              <Row icon={<Badge lvl="high">12</Badge>} label={text('legend.queue_high')} />
              <Row icon={<Badge lvl="none">•</Badge>} label={text('legend.queue_none')} />
            </ul>

            <h3>{text('legend.route')}</h3>
            <ul>
              <Row icon={<span className="legend-planet" />} label={text('legend.you')} />
              <Row icon={<Line color="#d6158c" dash="8 7" />} label={text('legend.route_preview')} />
              <Row icon={<Line color="#d6158c" width={7} />} label={text('legend.route_nav')} />
              <Row icon={<Badge lvl="low">✓</Badge>} label={text('legend.destination')} />
              <Row icon={<span className="zone-label avoided legend-sample">⚠</span>} label={text('legend.avoided')} />
              <Row icon={<span className="legend-letter">A</span>} label={text('legend.letters')} />
            </ul>

            <h3>{text('legend.evacuation')}</h3>
            <ul>
              <Row icon={<span className="legend-incident">⚠</span>} label={text('legend.evac_incident')} />
              <Row icon={<span className="legend-exit">🚪</span>} label={text('legend.evac_exit')} />
              <Row icon={<Line color="#16a34a" width={7} />} label={text('legend.evac_path')} />
            </ul>

            <ul className="legend-last">
              <Row icon={<span className="legend-rain" />} label={text('legend.rain')} />
            </ul>
          </div>
        </div>,
        document.querySelector('.crowdwise-app'),
      )}
    </>
  )
}
