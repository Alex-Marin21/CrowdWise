import { Check, CloudRain, Clock, ListChecks, TriangleAlert, UtensilsCrossed, Users } from 'lucide-react'
import { clock, describe, useText } from '../text.js'
import { EffectBar } from './charts.jsx'

const ICONS = { redirect: Users, queues: UtensilsCrossed, rain: CloudRain, show: Clock }

export function Severity({ level }) {
  const { t } = useText()
  return <span className={`severity is-${level}`}>{level !== 'opportunity' && <TriangleAlert size={13} />}{t(`cc.severity.${level}`)}</span>
}

// The plan of one decision: effect, steps and the button.
export function Plan({ decision, time, standName, applied, onApply, onClose }) {
  const text = useText()
  const { t } = text
  const d = describe(decision, text, applied?.at ?? time, standName)
  const due = applied && time >= applied.checkAt
  return (
    <div className="plan">
      <p className="plan-why">{d.why}</p>
      <EffectBar effect={d.effect} names={d.effect.forecast ? [t('cc.effect.dry'), t('cc.effect.rain')] : [t('cc.effect.before'), t('cc.effect.after')]} />
      <ol className="steps">{d.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {applied ? (
        <div className={`applied${due ? ' is-due' : ''}`}>
          <span><Check size={16} /> {due ? t('cc.applied_due', { time: clock(applied.checkAt) }) : t('cc.applied_at', { time: clock(applied.at), check: clock(applied.checkAt) })}</span>
          <button onClick={() => onClose(decision.id)}>{t(due ? 'cc.close_plan' : 'cc.cancel_plan')}</button>
        </div>
      ) : (
        <button className="primary" onClick={() => onApply(decision)}>{t('cc.apply')}</button>
      )}
    </div>
  )
}

export function DecisionRow({ decision, time, standName, open, current, applied, onToggle, children }) {
  const text = useText()
  const Icon = ICONS[decision.kind]
  const d = describe(decision, text, applied?.at ?? time, standName)
  return (
    <li className={`decision is-${decision.severity}${open ? ' is-open' : ''}${current ? ' is-current' : ''}`}>
      <button className="decision-head" aria-expanded={open} onClick={onToggle}>
        <span className="decision-icon"><Icon size={18} /></span>
        <span className="decision-title">{d.title}</span>
        {applied ? <span className="severity is-applied"><Check size={13} />{text.t('cc.applied')}</span> : <Severity level={decision.severity} />}
      </button>
      {open && children}
    </li>
  )
}

export default function Engine({ decisions, tested, time, standName, selected, current, applied, onSelect, onApply, onClose }) {
  const { t, number } = useText()
  return (
    <section className="panel engine">
      <header>
        <h2>{t('cc.engine.title')}</h2>
        <p>{tested ? t('cc.engine.tested', { n: number(tested), d: decisions.length }) : t('cc.engine.quiet_sub')}</p>
      </header>
      {decisions.length === 0 && (
        <div className="empty"><ListChecks size={22} /><p>{t('cc.engine.quiet')}</p></div>
      )}
      <ul className="decisions">
        {decisions.map((d) => (
          <DecisionRow key={d.id} decision={d} time={time} standName={standName} open={d.id === selected} current={d.id === current} applied={applied[d.id]} onToggle={() => onSelect(d.id === selected ? null : d.id)}>
            <Plan decision={d} time={time} standName={standName} applied={applied[d.id]} onApply={onApply} onClose={onClose} />
          </DecisionRow>
        ))}
      </ul>
    </section>
  )
}
