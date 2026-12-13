import { Fragment, useState } from 'react'
import { Siren, TriangleAlert, X } from 'lucide-react'
import { HORIZONS } from '../useCommand.js'
import { clock, describe, plusMinutes, useText } from '../text.js'
import { LineChart, Sparkline, useWidth } from '../ui/charts.jsx'
import { Plan, Severity } from '../ui/Engine.jsx'
import { Cell, ZoneChart } from '../ui/parts.jsx'

// ---------------------------------------------------------------- Live map: one zone
export function ZonePanel({ zone, data, standName, onClose }) {
  const { t, zone: name, number, percent } = useText()
  if (!zone) return <section className="panel side"><div className="empty"><p>{t('cc.zone.pick')}</p></div></section>
  const s = data.states[0][zone.id]
  const queues = data.now.queues.filter((q) => q.zone_id === zone.id).sort((a, b) => b.wait_minutes - a.wait_minutes).slice(0, 5)
  return (
    <section className="panel side zone-panel">
      <header>
        <h2>{name(zone.id)}</h2>
        <button className="icon" onClick={onClose} aria-label={t('cc.close')}><X size={18} /></button>
      </header>
      <p className={`zone-now is-${s.level}`}><b>{percent(s.density)}</b><span>{t(`cc.level.${s.level}`)}, {t(`trend.${s.trend}`)}</span></p>
      <dl className="facts">
        <div><dt>{t('cc.zone.people')}</dt><dd>{number(s.count)}</dd></div>
        <div><dt>{t('cc.zone.capacity')}</dt><dd>{number(zone.capacity)}</dd></div>
        {s.wait_minutes !== null && <div><dt>{t('cc.zone.wait')}</dt><dd>{t('cc.min', { n: s.wait_minutes })}</dd></div>}
      </dl>
      <ZoneChart timeline={data.timeline} zone={zone} title={t('cc.zone.evolution')} steps={25} />
      {queues.length > 0 && (
        <>
          <h3>{t('cc.zone.queues')}</h3>
          <ul className="rows">{queues.map((q) => <li key={q.stand_id}><span>{standName(q.stand_id)}</span><b>{t('cc.min', { n: q.wait_minutes })}</b></li>)}</ul>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- AI decisions: how the answer was found
export function DecisionDetail({ decision, data, zones, standName, applied, onApply, onClose, onProgress, onSimulate }) {
  const text = useText()
  const { t, zone: name, number, percent } = text
  const { report, timeline } = data
  if (!decision) return <section className="panel side"><div className="empty"><p>{t('cc.detail.pick')}</p></div></section>
  const d = describe(decision, text, report.time, standName)
  const zone = zones.find((z) => z.id === decision.zone_id)
  const at = (min) => (min === null ? t('cc.f.not_in_hour') : min === 0 ? t('cc.f.already') : t('cc.f.at', { time: clock(plusMinutes(report.time, min)), min }))
  return (
    <section className="panel side detail">
      <header><h2>{d.title}</h2><Severity level={decision.severity} /></header>
      <Plan decision={decision} time={report.time} standName={standName} applied={applied} onApply={onApply} onClose={onClose} onProgress={onProgress} onSimulate={onSimulate} />
      <h3>{t('cc.detail.how')}</h3>
      <p className="muted">{t(`cc.detail.how_${decision.kind}`, { n: number(decision.tested), staff: number(report.assumptions.staff_per), app: percent(decision.app_share ?? 0) })}</p>
      {decision.kind === 'prepare' && (
        <>
          <dl className="facts formulas">
            <div><dt>{t('cc.f.pace')}</dt><dd>{decision.peak_in ? t('cc.f.pace_calc', { peak: number(decision.people_peak), now: number(decision.people_now), min: decision.peak_in, pace: number(decision.pace, 1) }) : t('cc.f.pace_flat')}</dd></div>
            <div><dt>{t('cc.f.at80')}</dt><dd>{at(decision.at_80)}</dd></div>
            <div><dt>{t('cc.f.at100')}</dt><dd>{at(decision.at_100)}</dd></div>
            <div><dt>{t('cc.f.staff')}</dt><dd>{t('cc.f.staff_calc', { extra: number(decision.extra_people), per: number(decision.staff_per), n: number(decision.staff) })}<small>{t('cc.f.extra')}</small></dd></div>
          </dl>
          <h3>{t('cc.detail.accesses')}</h3>
          <table className="small">
            <thead><tr><th>{t('cc.zone')}</th><th>{t('cc.detail.walk')}</th><th>{t('cc.detail.people_now')}</th><th>{t('cc.detail.after')}</th></tr></thead>
            <tbody>{decision.accesses.map((a) => <tr key={a.zone_id} className={decision.main_accesses.includes(a.zone_id) ? 'is-selected' : ''}><th>{name(a.zone_id)}{decision.main_accesses.includes(a.zone_id) && <small> · {t('cc.detail.access_main')}</small>}</th><td>{t('cc.min', { n: a.walk_minutes })}</td><td>{number(a.people_now)}</td><td>{percent(a.density_now)}</td></tr>)}</tbody>
          </table>
          <ZoneChart timeline={timeline} zone={zone} steps={13} />
        </>
      )}
      {decision.kind === 'show' && (
        <table className="small">
          <thead><tr><th>{t('cc.detail.option')}</th><th>{t('cc.detail.red')}</th></tr></thead>
          <tbody>{decision.options.map((o, i) => <tr key={o.show_id + o.shift} className={i === 0 ? 'is-selected' : ''}><th>{t(o.shift < 0 ? 'cc.d.show_earlier' : 'cc.d.show_later', { name: o.name, min: Math.abs(o.shift) })}</th><td>{t('cc.min', { n: o.red_minutes })}</td></tr>)}</tbody>
        </table>
      )}
      {decision.kind === 'queues' && (
        <table className="small">
          <thead><tr><th>{t('cc.detail.from')}</th><th>{t('cc.detail.to')}</th></tr></thead>
          <tbody>{decision.tips.map((x) => <tr key={x.from_stand_id + x.stand_id}><th>{standName(x.from_stand_id)}</th><td>{standName(x.stand_id)}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Predictions
// Measured on evenings the model did not see: prediction/README.md (average error in people per zone).
const ACCURACY = [[15, 102, 175], [30, 133, 288], [60, 159, 475]]

export function Predictions({ data, zones, states, selected, onSelect }) {
  const { t, zone: name, number } = useText()
  const peak = (id) => Math.max(...HORIZONS.map((m) => states[m][id].density))
  const rows = [...zones].sort((a, b) => peak(b.id) - peak(a.id))
  const { timeline } = data
  const zone = zones.find((z) => z.id === selected) ?? rows[0]
  return (
    <div className="page predictions">
      <section className="panel matrix">
        <table>
          <thead><tr><th>{t('cc.zone')}</th><th>{t('cc.pred.evolution')}</th>{HORIZONS.map((m) => <th key={m}>{m ? t('cc.in_min', { n: m }) : t('time.now')}</th>)}</tr></thead>
          <tbody>
            {rows.map((z) => (
              <tr key={z.id} className={z.id === zone.id ? 'is-selected' : ''} onClick={() => onSelect(z.id)}>
                <th><button>{name(z.id)}</button></th>
                <td>{timeline && <Sparkline values={timeline.counts[z.id].slice(-25).map((n) => n / z.capacity)} future={timeline.predicted.map((p) => p.counts[z.id] / z.capacity)} max={1} />}</td>
                {HORIZONS.map((m) => <Cell key={m} z={states[m][z.id]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <ZoneChart timeline={timeline} zone={zone} steps={49} />
      <section className="panel accuracy">
        <header><h2>{t('cc.pred.accuracy')}</h2></header>
        <p className="muted">{t('cc.pred.accuracy_sub')}</p>
        <ul>
          {ACCURACY.map(([m, model, naive]) => (
            <li key={m}>
              <span>{t('cc.in_min', { n: m })}</span>
              <div><i style={{ width: `${(model / 475) * 100}%` }} /><b>{t('cc.pred.model', { n: number(model) })}</b></div>
              <div className="is-naive"><i style={{ width: `${(naive / 475) * 100}%` }} /><b>{t('cc.pred.naive', { n: number(naive) })}</b></div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- What if
export function WhatIf({ whatIf }) {
  const { t, zone: name, number, percent } = useText()
  const { options, gates, change, setChange, result, failed, index, setIndex, view, setView, moment, different } = whatIf
  const show = options?.shows.find((s) => s.id === change?.show)
  const red = result?.red_minutes
  const evacuation = result?.evacuation
  const verdict = evacuation || red?.change > red?.plan ? 'worse' : red?.change < red?.plan ? 'better' : 'same'
  return (
    <section className="panel side whatif">
      <header><h2>{t('cc.whatif.title')}</h2></header>
      {failed && <p className="alert">{t('whatif.error')}</p>}
      {options && change && (
        <>
          <h3>{t('cc.whatif.show')}</h3>
          {options.shows.length === 0 && <p className="muted">{t('whatif.no_shows')}</p>}
          <div className="choices">
            {options.shows.map((s) => (
              <button key={s.id} aria-pressed={s.id === change.show} onClick={() => setChange({ show: s.id, shift: s.shifts.includes(change.shift) ? change.shift : s.shifts.at(-1) })}>
                <b>{s.name}</b><small>{clock(s.start)}, {name(s.zone_id)}</small>
              </button>
            ))}
          </div>
          {show && (
            <div className="segments">
              {show.shifts.map((m) => <button key={m} aria-pressed={m === change.shift} onClick={() => setChange({ show: show.id, shift: m })}>{t(m < 0 ? 'whatif.earlier' : 'whatif.later', { min: Math.abs(m) })}</button>)}
            </div>
          )}
          <h3>{t('cc.whatif.gate')}</h3>
          <div className="choices">
            {gates.map((g) => <button key={g} aria-pressed={g === change.close_gate} onClick={() => setChange({ close_gate: g })}><b>{t('whatif.close_gate', { gate: name(g) })}</b></button>)}
          </div>
        </>
      )}
      {!failed && !moment && <p className="muted">{t('whatif.loading')}</p>}
      {moment && (
        <>
          <div className={`verdict is-${verdict}`}>
            {evacuation ? (
              <><b>{t('whatif.evac', { plan: Math.round(evacuation.plan), change: Math.round(evacuation.change) })}</b><p>{t('whatif.evac_note', { time: clock(moment.time), people: number(evacuation.people), target: evacuation.target })}</p></>
            ) : (
              <><b>{t(`whatif.${verdict}`)}</b><p>{t('whatif.red', red)}</p></>
            )}
          </div>
          <div className="segments">
            {['plan', 'change'].map((v) => <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{t(`whatif.${v}`)}</button>)}
          </div>
          {result.moments.length > 1 && (
            <label className="slider">
              <b>{clock(moment.time)}</b>
              <input type="range" min={0} max={result.moments.length - 1} value={index} onChange={(e) => setIndex(Number(e.target.value))} aria-label={t('cc.whatif.hour')} />
            </label>
          )}
          {different.length > 0 && (
            <table className="small">
              <thead><tr><th>{t('cc.zone')}</th><th>{t('whatif.plan')}</th><th>{t('whatif.change')}</th></tr></thead>
              <tbody>{(different.length > 6 ? [...different.slice(0, 5), different.at(-1)] : different).map((z) => <tr key={z.id}><th>{name(z.id)}</th><td><span className={`cell is-${z.plan.level}`}>{percent(z.plan.density)}</span></td><td><span className={`cell is-${z.change.level}`}>{percent(z.change.density)}</span></td></tr>)}</tbody>
            </table>
          )}
          <p className="muted">{t(evacuation ? 'whatif.sim' : 'whatif.note')}</p>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Incidents
export function Incidents({ data, zones, decisions, incident, plan, onIncident, onDecision }) {
  const { t, zone: name, number, percent } = useText()
  const [place, setPlace] = useState('nibiru_arena')
  const { now, states } = data
  const alerts = [...now.alerts].sort((a, b) => a.in_minutes - b.in_minutes || states[0][b.zone_id].density - states[0][a.zone_id].density)
  return (
    <section className="panel side incidents">
      <header><h2>{t('cc.inc.evac')}</h2></header>
      <p className="muted">{t('cc.inc.evac_sub')}</p>
      {!incident ? (
        <div className="incident-start">
          <label>{t('cc.inc.where')}
            <select value={place} onChange={(e) => setPlace(e.target.value)}>
              {zones.filter((z) => z.type !== 'outside').map((z) => <option key={z.id} value={z.id}>{name(z.id)}</option>)}
            </select>
          </label>
          <button className="danger" onClick={() => onIncident(place)}><Siren size={18} /> {t('cc.inc.start')}</button>
        </div>
      ) : (
        <>
          {plan ? (
            <>
              <p className={`zone-now is-${plan.risk === 'high' ? 'high' : 'low'}`}><b>{t('cc.min', { n: number(plan.total_minutes) })}</b><span>{t('cc.inc.total', { people: number(plan.total_people), target: plan.target_minutes })}</span></p>
              <ul className="gates">
                {plan.gates.map((g) => (
                  <li key={g.gate}>
                    <span><b>{name(g.gate)}</b><em>{t('cc.inc.gate', { people: number(g.people), min: number(g.clear_minutes) })}</em></span>
                    <i style={{ width: `${g.share * 100}%` }} />
                  </li>
                ))}
              </ul>
              {plan.cut_off.length > 0 && <p className="alert">{t('cc.inc.cut_off', { zones: plan.cut_off.map(name).join(', ') })}</p>}
            </>
          ) : <p className="muted">{t('cc.inc.loading')}</p>}
          <button className="secondary" onClick={() => onIncident(null)}>{t('evac.demo_end')}</button>
        </>
      )}
      <h3>{t('cc.inc.alerts', { n: alerts.length })}</h3>
      {alerts.length === 0 && <p className="muted">{t('alerts.empty')}</p>}
      <ul className="alert-list">
        {alerts.map((a) => {
          const decision = decisions.find((d) => d.kind === 'prepare' && d.zone_id === a.zone_id)
          return (
            <li key={a.zone_id + a.type} className={a.in_minutes ? 'is-medium' : 'is-high'}>
              <TriangleAlert size={17} />
              <span>{t(a.in_minutes ? `cc.alert.${a.type}` : 'cc.alert.overcrowded', { zone: name(a.zone_id), pct: percent(states[a.in_minutes || 0][a.zone_id].density), min: a.in_minutes })}</span>
              {decision && <button onClick={() => onDecision(decision.id)}>{t('cc.inc.see_plan')}</button>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- Analytics
export function Analytics({ data, zones, applied, standName }) {
  const text = useText()
  const { t, zone: name, number, percent } = text
  const [ref, { w }] = useWidth()
  const [hover, setHover] = useState(null)
  const { timeline } = data
  if (!timeline) return <div className="page analytics"><p className="muted">{t('cc.map.loading')}</p></div>
  const { times, counts, predicted } = timeline
  const inside = zones.filter((z) => z.type !== 'outside')
  const total = (get) => inside.reduce((n, z) => n + get(z.id), 0)
  const past = times.map((time, i) => ({ time, value: total((id) => counts[id][i]) }))
  const future = predicted.map((p) => ({ time: p.time, value: total((id) => p.counts[id]) }))
  const top = past.reduce((a, b) => (b.value > a.value ? b : a), past[0])
  const red = Object.fromEntries(inside.map((z) => [z.id, 5 * counts[z.id].filter((n) => n / z.capacity >= 0.8).length]))
  const worst = inside.reduce((a, b) => (red[b.id] > red[a.id] ? b : a))
  const group = 3 // one cell = 15 min
  const columns = Math.ceil(times.length / group)
  const names = 150
  const cell = Math.max(0, (w - names) / columns)
  const peak = (z) => Math.max(...counts[z.id]) / z.capacity
  const rows = [...inside].sort((a, b) => red[b.id] - red[a.id] || peak(b) - peak(a))
  const log = Object.values(applied)
  return (
    <div className="page analytics">
      <section className="panel total">
        <header><h2>{t('cc.an.total')}</h2><p className="keys"><span>{t('cc.chart.past')}</span><span className="is-future">{t('cc.chart.future')}</span></p></header>
        <LineChart past={past} future={future} format={(n) => number(n)} label={t('cc.an.total')} />
      </section>
      <section className="panel summary">
        <header><h2>{t('cc.an.evening')}</h2></header>
        <dl>
          <div><dt>{t('cc.an.peak')}</dt><dd>{number(top.value)}</dd><p>{t('cc.an.at', { time: clock(top.time) })}</p></div>
          <div><dt>{t('cc.an.worst')}</dt><dd>{red[worst.id] ? name(worst.id) : t('cc.an.none')}</dd>{red[worst.id] > 0 && <p>{t('cc.an.worst_note', { n: red[worst.id] })}</p>}</div>
          <div><dt>{t('cc.an.log')}</dt><dd>{log.length}</dd>{log.slice(-3).map((a) => <p key={a.decision.id}>{clock(a.at)} {describe(a.decision, text, a.at, standName).title}</p>)}</div>
        </dl>
      </section>
      <section className="panel heat">
        <header><h2>{t('cc.an.heat')}</h2>
          <p className="heat-key"><span>0%</span><i /><span>80%</span><b />{t('cc.level.high')}</p>
        </header>
        <div ref={ref} className="heat-grid" onPointerLeave={() => setHover(null)}>
          {w > 0 && rows.map((z) => (
            <Fragment key={z.id}>
              <span className="heat-name">{name(z.id)}</span>
              <div>
                {Array.from({ length: columns }, (_, c) => {
                  const part = counts[z.id].slice(c * group, (c + 1) * group)
                  const d = Math.max(...part) / z.capacity
                  return <i key={c} style={{ width: cell, '--d': Math.min(d / 0.8, 1) }} className={d >= 0.8 ? 'is-full' : ''} onPointerEnter={() => setHover({ z, c, d })} />
                })}
              </div>
            </Fragment>
          ))}
          <span />
          <div className="heat-hours">{Array.from({ length: columns }, (_, c) => (c % 4 === 0 ? <time key={c} style={{ left: c * cell }}>{clock(times[c * group])}</time> : null))}</div>
        </div>
        <p className="muted heat-read">{hover ? t('cc.an.read', { zone: name(hover.z.id), time: clock(times[hover.c * group]), pct: percent(hover.d) }) : t('cc.an.hint')}</p>
      </section>
    </div>
  )
}
