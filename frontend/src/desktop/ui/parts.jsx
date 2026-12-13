import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { HORIZONS } from '../useCommand.js'
import { clock, useText } from '../text.js'
import { LineChart } from './charts.jsx'

export function Kpis({ data, zones }) {
  const { t, number, signed } = useText()
  const { report, states, now, evacuation } = data
  const inside = zones.filter((z) => z.type !== 'outside')
  const full = (m) => inside.filter((z) => states[m][z.id].level === 'high').length
  const queues = now.queues.map((q) => q.wait_minutes)
  const delta = report.people - report.people_15_min_ago
  const Trend = delta > 200 ? ArrowUpRight : delta < -200 ? ArrowDownRight : ArrowRight
  const items = [
    { label: t('cc.kpi.people'), value: number(report.people), note: <><Trend size={15} /> {t('cc.kpi.people_note', { n: signed(delta) })}</> },
    { label: t('cc.kpi.full'), value: full(0), of: inside.length, note: t('cc.kpi.full_note', { n: full(30) }), level: full(0) ? 'high' : 'low' },
    { label: t('cc.kpi.queue'), value: t('cc.min', { n: number(queues.reduce((a, b) => a + b, 0) / queues.length, 1) }), note: t('cc.kpi.queue_note', { n: Math.max(...queues) }), level: Math.max(...queues) >= 15 ? 'medium' : 'low' },
    evacuation && { label: t('cc.kpi.evac'), value: t('cc.min', { n: number(evacuation.total_minutes) }), note: t('cc.kpi.evac_note', { n: evacuation.target_minutes }), level: evacuation.total_minutes > evacuation.target_minutes ? 'medium' : 'low' },
  ].filter(Boolean)
  return (
    <dl className="panel kpis">
      {items.map((k) => (
        <div key={k.label} className={k.level ? `is-${k.level}` : ''}>
          <dt>{k.label}</dt>
          <dd>{k.value}{k.of && <small> / {k.of}</small>}</dd>
          <p>{k.note}</p>
        </div>
      ))}
    </dl>
  )
}

export const Cell = ({ z }) => {
  const { percent } = useText()
  return <td><span className={`cell is-${z.level}`}>{percent(z.density)}</span></td>
}

// The zones that will be the fullest in the next hour.
export function Forecast({ states, zones, limit, selected, onSelect }) {
  const { t, zone } = useText()
  const peak = (id) => Math.max(...HORIZONS.map((m) => states[m][id].density))
  const rows = zones.filter((z) => z.type !== 'outside').sort((a, b) => peak(b.id) - peak(a.id)).slice(0, limit)
  return (
    <section className="panel forecast">
      <header><h2>{t('cc.forecast.title')}</h2></header>
      <table>
        <thead><tr><th>{t('cc.zone')}</th>{HORIZONS.map((m) => <th key={m}>{m ? `+${m}` : t('time.now')}</th>)}</tr></thead>
        <tbody>
          {rows.map((z) => (
            <tr key={z.id} className={z.id === selected ? 'is-selected' : ''}>
              <th><button onClick={() => onSelect(z.id)}>{zone(z.id)}</button></th>
              {HORIZONS.map((m) => <Cell key={m} z={states[m][z.id]} />)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** How full one zone was and will be. planned = the states with the applied measures, or the same states. */
export function ZoneChart({ timeline, zone, planned, steps = 24, title, children }) {
  const { t, percent, zone: name } = useText()
  if (!timeline || !zone) return null
  const from = Math.max(0, timeline.times.length - steps)
  const past = timeline.times.slice(from).map((time, i) => ({ time, value: timeline.counts[zone.id][from + i] / zone.capacity }))
  const future = timeline.predicted.map((p) => ({ time: p.time, value: p.counts[zone.id] / zone.capacity }))
  const moved = planned ? timeline.predicted.map((p) => ({ time: p.time, value: (p.counts[zone.id] + planned) / zone.capacity })) : []
  return (
    <section className="panel zone-chart">
      <header>
        <h2>{title ?? name(zone.id)}</h2>
        <p className="keys"><span>{t('cc.chart.past')}</span><span className="is-future">{t('cc.chart.future')}</span>{moved.length > 0 && <span className="is-plan">{t('cc.chart.plan')}</span>}</p>
        {children}
      </header>
      <LineChart past={past} future={future} plan={moved} names={{ plan: t('cc.chart.plan') }} format={percent} floorMax={1} limit={{ value: 0.8, label: t('cc.chart.limit') }} label={t('cc.chart.zone_label', { zone: name(zone.id) })} />
    </section>
  )
}

export function Program({ program, time, limit }) {
  const { t, zone } = useText()
  // what happens next: shows that start or end
  const events = program.flatMap((e) => [
    e.start > time && { ...e, at: e.start, kind: 'start' },
    { ...e, at: e.end, kind: 'end' },
  ]).filter((e) => e && e.at > time).sort((a, b) => a.at.localeCompare(b.at)).slice(0, limit)
  return (
    <section className="panel program">
      <header><h2>{t('cc.program.title')}</h2></header>
      {events.length === 0 && <p className="muted">{t('cc.program.empty')}</p>}
      <ul>
        {events.map((e) => (
          <li key={e.zone_id + e.at + e.kind} className={`is-${e.kind}`}>
            <time>{clock(e.at)}</time>
            <span><b>{e.name}</b><small>{t(`cc.program.${e.kind}`, { zone: zone(e.zone_id) })}</small></span>
          </li>
        ))}
      </ul>
    </section>
  )
}
