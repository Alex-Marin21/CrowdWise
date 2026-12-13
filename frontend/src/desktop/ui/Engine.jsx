import { Check, CloudRain, Clock, FlaskConical, ListChecks, TriangleAlert, UtensilsCrossed, Users } from 'lucide-react'
import { clock, describe, progress, useText } from '../text.js'
import { EffectBar } from './charts.jsx'

const ICONS = { prepare: Users, queues: UtensilsCrossed, rain: CloudRain, show: Clock }

export function Severity({ level }) {
  const { t } = useText()
  return <span className={`severity is-${level}`}>{level !== 'opportunity' && <TriangleAlert size={13} />}{t(`cc.severity.${level}`)}</span>
}

// After the plan starts: tick the steps, count the crew.
function Checklist({ d, decision, plan, onProgress }) {
  const { t, number } = useText()
  const { steps, isDone, done } = progress(d, decision, plan)
  const save = (patch) => onProgress(decision.id, patch)
  const toggle = (i) => {
    if (steps[i] === d.staffStep) return save({ sent: isDone(i) ? 0 : decision.staff })
    const before = plan.done ?? []
    save({ done: before.includes(i) ? before.filter((x) => x !== i) : [...before, i] })
  }
  return (
    <div className="checklist">
      <p className="checklist-sum"><b>{t(done === steps.length ? 'cc.ready.all' : 'cc.ready.some', { done, all: steps.length })}</b></p>
      <ul>
        {steps.map((s, i) => (
          <li key={s} className={isDone(i) ? 'is-done' : ''}>
            <label><input type="checkbox" checked={isDone(i)} onChange={() => toggle(i)} /><span>{s}</span></label>
            {s === d.staffStep && (
              <label className="crew">{t('cc.ready.sent')}
                <input type="number" min="0" max="9999" value={plan.sent ?? 0} onChange={(e) => save({ sent: Math.max(0, Math.min(9999, Math.round(Number(e.target.value)) || 0)) })} />
                {t('cc.ready.of', { n: number(decision.staff) })}
              </label>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

// At the check time: what we predicted when the plan started against what was counted.
function Verification({ plan }) {
  const { t, percent } = useText()
  const { start, predicted, actual } = plan
  const off = Math.abs(Math.round(predicted * 100) - Math.round(actual * 100))
  return (
    <div className="verification">
      <dl>
        <div><dt>{t('cc.verify.start', { time: clock(plan.at) })}</dt><dd>{percent(start)}</dd></div>
        <div><dt>{t('cc.verify.predicted', { time: clock(plan.checkAt) })}</dt><dd>{percent(predicted)}</dd></div>
        <div><dt>{t('cc.verify.actual', { time: clock(plan.checkAt) })}</dt><dd>{percent(actual)}</dd></div>
      </dl>
      <p>{off ? t('cc.verify.off', { n: off }) : t('cc.verify.exact')} {t('cc.verify.note')}</p>
    </div>
  )
}

// The plan of one decision: effect, steps and the button.
export function Plan({ decision, time, standName, applied, onApply, onClose, onProgress, onSimulate }) {
  const text = useText()
  const { t } = text
  const d = describe(decision, text, applied?.at ?? time, standName)
  const due = applied && time >= applied.checkAt
  return (
    <div className="plan">
      <p className="plan-why">{d.why}</p>
      {due && applied.actual != null ? <Verification plan={applied} /> : <EffectBar effect={d.effect} names={d.names} />}
      {applied ? <Checklist d={d} decision={decision} plan={applied} onProgress={onProgress} /> : <ol className="steps">{d.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      {applied ? (
        <div className={`applied${due ? ' is-due' : ''}`}>
          <span><Check size={16} /> {due ? t('cc.applied_due', { time: clock(applied.checkAt) }) : t('cc.applied_at', { time: clock(applied.at), check: clock(applied.checkAt) })}</span>
          <button onClick={() => onClose(decision.id)}>{t(due ? 'cc.close_plan' : 'cc.cancel_plan')}</button>
        </div>
      ) : (
        <button className="primary" onClick={() => onApply(decision)}>{t('cc.apply')}</button>
      )}
      {decision.kind === 'show' && <button className="secondary" onClick={() => onSimulate({ show: decision.show.show_id, shift: decision.show.shift })}><FlaskConical size={16} /> {t('cc.see_simulator')}</button>}
    </div>
  )
}

export function DecisionRow({ decision, time, standName, open, current, applied, onToggle, children }) {
  const text = useText()
  const Icon = ICONS[decision.kind]
  const d = describe(decision, text, applied?.at ?? time, standName)
  const { steps, done } = progress(d, decision, applied)
  return (
    <li className={`decision is-${decision.severity}${open ? ' is-open' : ''}${current ? ' is-current' : ''}`}>
      <button className="decision-head" aria-expanded={open} onClick={onToggle}>
        <span className="decision-icon"><Icon size={18} /></span>
        <span className="decision-title">{d.title}</span>
        {applied ? <span className="severity is-applied"><Check size={13} />{done === steps.length ? text.t('cc.ready.badge') : `${text.t('cc.applied')} ${done}/${steps.length}`}</span> : <Severity level={decision.severity} />}
      </button>
      {open && children}
    </li>
  )
}

export default function Engine({ decisions, tested, time, standName, selected, current, applied, onSelect, onApply, onClose, onProgress, onSimulate }) {
  const { t, number } = useText()
  return (
    <section className="panel engine">
      <header>
        <h2>{t('cc.engine.title')}</h2>
        <p>{!decisions.length ? t('cc.engine.quiet_sub') : tested ? t('cc.engine.tested', { n: number(tested), d: decisions.length }) : t('cc.engine.count', { d: decisions.length })}</p>
      </header>
      {decisions.length === 0 && (
        <div className="empty"><ListChecks size={22} /><p>{t('cc.engine.quiet')}</p></div>
      )}
      <ul className="decisions">
        {decisions.map((d) => (
          <DecisionRow key={d.id} decision={d} time={time} standName={standName} open={d.id === selected} current={d.id === current} applied={applied[d.id]} onToggle={() => onSelect(d.id === selected ? null : d.id)}>
            <Plan decision={d} time={time} standName={standName} applied={applied[d.id]} onApply={onApply} onClose={onClose} onProgress={onProgress} onSimulate={onSimulate} />
          </DecisionRow>
        ))}
      </ul>
    </section>
  )
}
