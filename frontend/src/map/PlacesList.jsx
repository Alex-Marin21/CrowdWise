import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { List, Search, X } from 'lucide-react'
import { CATEGORIES } from './standCodes.js'

// "All places": every stand with its map code (M1, B4...), per category, with the queue now.
// Tap a place → the list closes and the app opens the stand (map shows it + the route), like a pin tap.
const DEFAULT_TEXT = {
  'places.title': 'All places',
  'places.search': 'Search a place…',
  'places.all': 'All',
  'places.none': 'Nothing found',
  'places.min': 'min',
  'legend.place_food': 'Food & restaurants',
  'legend.place_nightlife': 'Bars & nightlife',
  'legend.place_coffee': 'Coffee',
  'legend.place_shopping': 'Shops',
  'legend.place_beauty': 'Beauty',
  'legend.place_fun': 'Activities & games',
  'legend.place_info': 'Info & services',
  'legend.place_medical': 'Medical',
  'legend.place_wc': 'Toilets',
  'legend.place_events': 'Events',
  'legend.place_gate': 'Entrances',
}
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function PlacesList({ stands, codes, queues, zoneName, zoneById, onPick, t }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const text = (k) => {
    const v = t?.(k)
    return v && v !== k ? v : DEFAULT_TEXT[k]
  }
  const waitOf = useMemo(() => Object.fromEntries((queues ?? []).map((x) => [x.stand_id, x])), [queues])

  const groups = CATEGORIES.map(([list, , , color]) => ({
    list,
    color,
    items: stands
      .filter((s) => codes[s.id]?.list === list)
      .filter((s) => !q || fold(`${s.name} ${codes[s.id].code}`).includes(fold(q)))
      .sort((a, b) => parseInt(codes[a.id].code.replace(/\D/g, '')) - parseInt(codes[b.id].code.replace(/\D/g, ''))),
  })).filter((g) => g.items.length && (tab === 'all' || g.list === tab))
  const tabs = CATEGORIES.filter(([list]) => stands.some((s) => codes[s.id]?.list === list))

  const pick = (id) => {
    setOpen(false)
    onPick?.(id)
  }

  return (
    <>
      <button className="map-places-btn" onClick={() => setOpen(true)} aria-label={text('places.title')}>
        <List size={20} />
      </button>
      {/* outside the map, so it opens over the search bar and the menu button */}
      {open && createPortal(
        <div className="map-legend-back" onClick={() => setOpen(false)}>
          <div className="map-legend places" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={text('places.title')}>
            <div className="legend-head">
              <h2>{text('places.title')}</h2>
              <button onClick={() => setOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <label className="places-search">
              <Search size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={text('places.search')} />
            </label>
            <div className="places-tabs">
              <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
                {text('places.all')}
              </button>
              {tabs.map(([list, , letter, color]) => (
                <button key={list} className={tab === list ? 'on' : ''} onClick={() => setTab(list)} style={{ '--c': color }}>
                  <b>{letter}</b> {text(`legend.place_${list}`)}
                </button>
              ))}
            </div>

            {groups.map((g) => (
              <section key={g.list}>
                <h3>{text(`legend.place_${g.list}`)} · {g.items.length}</h3>
                <ul>
                  {g.items.map((s) => {
                    const w = waitOf[s.id]
                    const z = zoneById[s.zone_id]
                    return (
                      <li key={s.id}>
                        <button className="place-row" onClick={() => pick(s.id)}>
                          <span className="place-code" style={{ background: g.color }}>{codes[s.id].code}</span>
                          <span className="place-name">
                            <b>{s.name}</b>
                            {z && <small>{zoneName(z)}</small>}
                          </span>
                          {w && (
                            <span className={`place-wait lvl-${w.queue_level}`}>
                              {w.wait_minutes} {text('places.min')}
                            </span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
            {!groups.length && <p className="places-none">{text('places.none')}</p>}
          </div>
        </div>,
        document.querySelector('.crowdwise-app'),
      )}
    </>
  )
}
