import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, BrainCircuit, ChevronDown, CloudRain, FlaskConical, LayoutDashboard, Map as MapIcon, RotateCcw, Siren, TrendingUp, WifiOff } from 'lucide-react'
import { getDemo, setDemo } from '../api.js'
import { useWhatIf } from '../hooks/useWhatIf.js'
import { get } from './api.js'
import CrowdMap from './map/CrowdMap.jsx'
import { clock, plusMinutes, useText } from './text.js'
import Engine from './ui/Engine.jsx'
import { Forecast, Kpis, Program, ZoneChart } from './ui/parts.jsx'
import { useCommand, useEvacuationAt, withMoves } from './useCommand.js'
import { Analytics, DecisionDetail, Incidents, Predictions, WhatIf, ZonePanel } from './views/panels.jsx'

const VIEWS = [['overview', LayoutDashboard], ['map', MapIcon], ['decisions', BrainCircuit], ['predictions', TrendingUp], ['whatif', FlaskConical], ['incidents', Siren], ['analytics', BarChart3]]
const NO_MAP = ['predictions', 'analytics']
const CHECK_AFTER = 15 // minutes
const APPLIED_KEY = 'crowdwise_applied'
const MOMENTS = ['21:00', '22:05', '23:20', '00:30', '02:40'] // the same as the demo panel of the phone app

const viewFromUrl = () => {
  const v = window.location.hash.slice(1)
  return VIEWS.some(([id]) => id === v) ? v : 'overview'
}

function loadApplied() {
  try {
    return JSON.parse(sessionStorage.getItem(APPLIED_KEY)) ?? {}
  } catch {
    return {}
  }
}

// Seconds from `iso` to `hhmm` in the same evening; after midnight still counts as that evening.
function secondsTo(iso, hhmm) {
  const minutes = (s) => {
    const [h, m] = s.split(':').map(Number)
    return (h < 6 ? h + 24 : h) * 60 + m
  }
  return (minutes(hhmm) - minutes(clock(iso))) * 60 - Number(iso.slice(17, 19))
}

export default function CommandCenter() {
  const text = useText()
  const { t, lang, setLang } = text
  const [zones, setZones] = useState([])
  const [stands, setStands] = useState({})
  const [view, setView] = useState(viewFromUrl)
  const [minutes, setMinutes] = useState(0)
  const [zoneId, setZoneId] = useState(null)
  const [decisionId, setDecisionId] = useState(undefined) // undefined = the most urgent one, null = none
  const [applied, setApplied] = useState(loadApplied) // { id: { decision, at, checkAt } }
  const [incident, setIncident] = useState(null)
  const [reload, setReload] = useState(0)

  const data = useCommand(reload)
  const { report, states, offline } = data
  const whatIf = useWhatIf(view === 'whatif', t)
  const evacuation = useEvacuationAt(incident, reload)

  useEffect(() => {
    let alive = true
    let timer
    const load = () => Promise.all([get('/api/zones'), get('/api/stands')])
      .then(([z, s]) => {
        if (!alive) return
        setZones(z)
        setStands(Object.fromEntries(s.map((x) => [x.id, x.name])))
      })
      .catch(() => { timer = setTimeout(load, 2000) })
    load()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    const back = () => setView(viewFromUrl())
    window.addEventListener('hashchange', back)
    return () => window.removeEventListener('hashchange', back)
  }, [])
  const open = (v) => { window.location.hash = v }

  useEffect(() => {
    try {
      sessionStorage.setItem(APPLIED_KEY, JSON.stringify(applied))
    } catch {
      /* storage not available: lost on refresh */
    }
  }, [applied])

  const standName = useCallback((id) => stands[id] ?? id, [stands])

  // a measure in progress stays on the list even when the engine would not suggest it any more
  const decisions = useMemo(() => {
    if (!report) return []
    const fresh = report.decisions.map((d) => applied[d.id]?.decision ?? d)
    return [...fresh, ...Object.values(applied).map((a) => a.decision).filter((d) => !fresh.some((f) => f.id === d.id))]
  }, [report, applied])
  const decision = decisionId === null ? null : decisions.find((d) => d.id === decisionId) ?? decisions[0] ?? null

  const measures = useMemo(() => Object.values(applied).map((a) => a.decision), [applied])
  const planned = useMemo(() => {
    if (!states) return null
    return Object.fromEntries(Object.entries(states).map(([m, s]) => [m, Number(m) ? withMoves(s, measures, zones) : s]))
  }, [states, measures, zones])
  const movedIn = useCallback((id) => measures.flatMap((d) => d.moves ?? []).reduce((n, m) => n + (m.to === id ? m.people : 0) - (m.from === id ? m.people : 0), 0), [measures])

  const apply = (d) => setApplied((a) => ({ ...a, [d.id]: { decision: d, at: report.time, checkAt: plusMinutes(report.time, CHECK_AFTER) } }))
  const close = (id) => setApplied((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== id)))

  const changeDemo = (next) => {
    setDemo(next)
    setApplied({})
    setIncident(null)
    setDecisionId(undefined)
    setReload((n) => n + 1)
  }
  const jump = (to) => changeDemo({ ...getDemo(), offset: getDemo().offset + secondsTo(report.time, to) })

  if (!states || !zones.length) {
    return (
      <main className="boot">
        <img src="/favicon.svg" alt="" width="56" height="56" />
        <h1>CrowdWise</h1>
        <p>{offline ? t('cc.boot.offline') : t('cc.boot.loading')}</p>
      </main>
    )
  }

  const withEngine = view === 'overview' || view === 'decisions'
  const zone = zones.find((z) => z.id === zoneId)
  const chartZone = zones.find((z) => z.id === (zoneId ?? decision?.zone_id)) ?? zones.find((z) => z.id === 'nibiru_arena')
  const timeAt = (m) => clock(plusMinutes(report.time, m))

  // what the map shows in each view
  const map = { states: planned[minutes], selected: zoneId, minutes, onMinutes: setMinutes, timeAt, raining: data.now.raining }
  if (withEngine && decision) {
    map.flows = (decision.moves ?? []).map((m) => m.path)
    map.focus = decision.moves?.length ? [decision.zone_id, ...decision.moves.map((m) => m.to)] : null
    map.selected = zoneId ?? decision.zone_id
  }
  if (minutes && measures.some((d) => d.moves?.length)) map.caption = t('cc.map.with_plan')
  if (view === 'whatif') {
    const changed = whatIf.zones && Object.fromEntries(whatIf.zones.map((z) => [z.id, z]))
    Object.assign(map, {
      states: changed ?? states[0], onMinutes: null, selected: null, notes: whatIf.notes && Object.fromEntries(Object.entries(whatIf.notes).map(([id, n]) => [id, n.text])), raining: false,
      focus: whatIf.different.length ? whatIf.different.map((z) => z.id) : null,
      caption: whatIf.moment && t('cc.map.whatif', { time: clock(whatIf.moment.time), version: t(`whatif.${whatIf.view}`) }),
    })
  }
  if (view === 'incidents') {
    Object.assign(map, { states: states[0], onMinutes: null, selected: incident, caption: incident && t('cc.map.evac') })
    if (evacuation) {
      const links = new Set(evacuation.zones.flatMap((z) => z.path.slice(1).map((b, i) => `${z.path[i]}|${b}`)))
      map.flows = [...links].map((l) => l.split('|'))
      map.notes = { ...Object.fromEntries(evacuation.gates.map((g) => [g.gate, t('cc.min', { n: Math.round(g.clear_minutes) })])), [incident]: t('cc.inc.tag') }
    }
  }
  const pickZone = (id) => setZoneId((z) => (z === id ? null : id))

  return (
    <div className="shell">
      <nav className="nav" aria-label="CrowdWise">
        <a className="brand" href="#overview">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <span><b>CrowdWise</b><small>NIBIRU, Costinești</small></span>
        </a>
        <ul>
          {VIEWS.map(([id, Icon]) => {
            const count = id === 'decisions' ? decisions.filter((d) => !applied[d.id]).length : id === 'incidents' ? data.now.alerts.length : 0
            return (
              <li key={id}>
                <button title={t(`cc.nav.${id}`)} aria-label={t(`cc.nav.${id}`)} aria-current={view === id ? 'page' : undefined} onClick={() => open(id)}>
                  <Icon size={19} /><span>{t(`cc.nav.${id}`)}</span>{count > 0 && <em>{count}</em>}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="nav-note">{t('cc.nav.note')}</p>
      </nav>

      <header className="top">
        <div>
          <h1>{t(`cc.title.${view}`)}</h1>
          <p>{t(`cc.sub.${view}`)}</p>
        </div>
        {offline && <span className="chip is-high"><WifiOff size={15} /> {t('cc.offline')}</span>}
        {(report.raining || report.rain) && <span className="chip"><CloudRain size={15} /> {report.raining ? t('cc.rain_now', { time: clock(report.rain.end) }) : t('cc.rain_next', { time: clock(report.rain.start) })}</span>}
        <details className="replay">
          <summary><time>{clock(report.time)}</time><span>{text.date(report.time)}<small>{t('cc.replay')}</small></span><ChevronDown size={16} /></summary>
          <div>
            <p>{t('cc.jump')}</p>
            {MOMENTS.map((m) => <button key={m} onClick={(e) => { e.currentTarget.closest('details').open = false; jump(m) }}><b>{m}</b>{t(`cc.at_${m.replace(':', '')}`)}</button>)}
            <button onClick={(e) => { e.currentTarget.closest('details').open = false; changeDemo({ offset: 0 }) }}><RotateCcw size={15} />{t('demo.reset')}</button>
          </div>
        </details>
        <div className="lang" role="group" aria-label="Language">
          {['ro', 'en'].map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
        </div>
      </header>

      <main className="content" data-view={view}>
        <CrowdMap key="map" hidden={NO_MAP.includes(view)} zones={zones} onSelect={pickZone} {...map} />
        {view === 'overview' && (
          <>
            <Kpis data={data} zones={zones} />
            <Engine decisions={decisions} tested={report.tested} time={report.time} standName={standName} selected={decision?.id} applied={applied} onSelect={(id) => { setDecisionId(id); setZoneId(null) }} onApply={apply} onClose={close} />
            <div className="bottom">
              <Forecast states={planned} zones={zones} limit={5} selected={chartZone.id} onSelect={pickZone} />
              <ZoneChart timeline={data.timeline} zone={chartZone} planned={movedIn(chartZone.id)} steps={25} />
              <Program program={report.program} time={report.time} limit={4} />
            </div>
          </>
        )}
        {view === 'map' && <ZonePanel zone={zone} data={data} standName={standName} onClose={() => setZoneId(null)} />}
        {view === 'decisions' && (
          <>
            <Engine decisions={decisions} tested={report.tested} time={report.time} standName={standName} selected={null} applied={applied} onSelect={(id) => { setDecisionId(id ?? decision?.id); setZoneId(null) }} current={decision?.id} />
            <DecisionDetail decision={decision} data={data} zones={zones} standName={standName} applied={decision && applied[decision.id]} onApply={apply} onClose={close} />
          </>
        )}
        {view === 'predictions' && <Predictions data={data} zones={zones} states={planned} selected={zoneId} onSelect={setZoneId} moved={movedIn} />}
        {view === 'whatif' && <WhatIf whatIf={whatIf} />}
        {view === 'incidents' && <Incidents data={data} zones={zones} decisions={decisions} incident={incident} plan={evacuation} onIncident={setIncident} onDecision={(id) => { setDecisionId(id); setZoneId(null); open('decisions') }} />}
        {view === 'analytics' && <Analytics data={data} zones={zones} applied={applied} standName={standName} />}
      </main>
    </div>
  )
}
