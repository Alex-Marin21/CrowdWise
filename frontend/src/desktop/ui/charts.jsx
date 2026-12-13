import { useLayoutEffect, useRef, useState } from 'react'
import { clock } from '../text.js'

const ms = (iso) => Date.parse(`${iso}Z`)

export function useWidth() {
  const ref = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [])
  return [ref, size]
}

const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')

/**
 * past / future / plan: [{ time, value }]. The future starts at the last point of the past.
 * limit: { value, label } a line that should not be crossed; format: value -> text
 */
export function LineChart({ past, future = [], plan = [], limit, format, label, names, floorMax = 0 }) {
  const [ref, { w, h }] = useWidth()
  const [hover, setHover] = useState(null)
  const last = past.at(-1)
  const ahead = last ? [last, ...future] : []
  const planned = plan.length && last ? [last, ...plan] : []
  const all = [...past, ...future, ...plan]
  const box = { l: 44, r: 22, t: 12, b: 22 }
  const highest = Math.max(floorMax, limit?.value ?? 0, ...all.map((p) => p.value)) || 1
  // round numbers on the axis, at most 4 steps
  const unit = 10 ** Math.floor(Math.log10(highest / 4))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * unit).find((s) => highest / s <= 4.2)
  const top = highest * 1.06
  const [t0, t1] = all.length ? [ms(all[0].time), Math.max(...all.map((p) => ms(p.time)))] : [0, 1]
  const x = (iso) => box.l + ((ms(iso) - t0) / (t1 - t0 || 1)) * (w - box.l - box.r)
  const y = (v) => h - box.b - (v / top) * (h - box.t - box.b)
  const line = (points) => path(points.map((p) => [x(p.time), y(p.value)]))
  const spots = [...past, ...future]

  const hours = (t1 - t0) / 3600000
  const room = Math.max(1, (w - box.l - box.r) / 52) // labels that fit
  const every = [15, 30, 60, 120, 180, 240].find((m) => (hours * 60) / m <= room) ?? 360
  const ticks = []
  for (let t = Math.ceil(t0 / (every * 60000)) * every * 60000; t <= t1; t += every * 60000) ticks.push(new Date(t).toISOString().slice(0, 19))

  const move = (e) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    setHover(spots.reduce((best, p, i) => (Math.abs(x(p.time) - px) < Math.abs(x(spots[best].time) - px) ? i : best), 0))
  }
  const point = hover !== null ? spots[hover] : null
  const planPoint = point && plan.find((p) => p.time === point.time)

  return (
    <figure className="chart" ref={ref}>
      {w > 0 && h > 0 && last && (
        <svg width={w} height={h} role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {Array.from({ length: Math.floor(top / step) + 1 }, (_, k) => {
            const v = k * step
            return (
              <g key={k}>
                <line x1={box.l} x2={w - box.r} y1={y(v)} y2={y(v)} className="chart-grid" />
                <text x={box.l - 8} y={y(v) + 4} textAnchor="end">{format(v)}</text>
              </g>
            )
          })}
          {ticks.map((t) => <text key={t} x={x(t)} y={h - 5} textAnchor="middle">{clock(t)}</text>)}
          <rect x={x(last.time)} y={box.t} width={Math.max(0, w - box.r - x(last.time))} height={h - box.t - box.b} className="chart-future" />
          <path d={`${line(past)}L${x(last.time)},${y(0)}L${x(past[0].time)},${y(0)}Z`} className="chart-area" />
          {limit && (
            <>
              <line x1={box.l} x2={w - box.r} y1={y(limit.value)} y2={y(limit.value)} className="chart-limit" />
              <text x={box.l + 6} y={y(limit.value) - 5} className="chart-limit-text">{limit.label}</text>
            </>
          )}
          <path d={line(past)} className="chart-line" />
          <path d={line(ahead)} className="chart-line is-future" />
          {planned.length > 0 && <path d={line(planned)} className="chart-line is-plan" />}
          {future.map((p) => <circle key={p.time} cx={x(p.time)} cy={y(p.value)} r="4" className="chart-dot" />)}
          {plan.map((p) => <circle key={p.time} cx={x(p.time)} cy={y(p.value)} r="4" className="chart-dot is-plan" />)}
          <circle cx={x(last.time)} cy={y(last.value)} r="5" className="chart-dot is-now" />
          {point && <line x1={x(point.time)} x2={x(point.time)} y1={box.t} y2={h - box.b} className="chart-cross" />}
        </svg>
      )}
      {point && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(x(point.time), 70), w - 70) }}>
          <span>{clock(point.time)}</span> <b>{format(point.value)}</b>
          {planPoint && <i>{names?.plan} {format(planPoint.value)}</i>}
        </div>
      )}
    </figure>
  )
}

export function Sparkline({ values, future = [], max }) {
  const [w, h] = [132, 26]
  const all = [...values, ...future]
  const top = Math.max(max ?? 0, ...all) || 1
  const at = all.map((v, i) => [2 + (i / (all.length - 1 || 1)) * (w - 4), h - 2 - (v / top) * (h - 4)])
  const now = values.length - 1
  return (
    <svg width={w} height={h} className="spark" aria-hidden="true">
      <path d={path(at.slice(0, now + 1))} className="chart-line" />
      <path d={path(at.slice(now))} className="chart-line is-future" />
      {at[now] && <circle cx={at[now][0]} cy={at[now][1]} r="2.5" className="chart-dot is-now" />}
    </svg>
  )
}

/** Before and after on one bar; `limit` = the full line. */
export function EffectBar({ effect, names }) {
  const at = (v) => `${Math.min(100, (v / effect.max) * 100)}%`
  return (
    <div className={`effect${effect.forecast ? ' is-forecast' : ''}${effect.to >= effect.limit ? ' is-over' : ''}`}>
      <div className="effect-label">{effect.label}</div>
      <div className="effect-numbers">
        <span><small>{names[0]}</small>{effect.before}</span>
        <span><small>{names[1]}</small>{effect.after}</span>
      </div>
      <div className="effect-track">
        <i style={{ width: at(Math.max(effect.from, effect.to)) }} />
        <b style={{ width: at(Math.min(effect.from, effect.to)) }} />
        {effect.limit && <u style={{ left: at(effect.limit) }} />}
      </div>
    </div>
  )
}
