import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'

const VERDICTS = {
  better: 'bg-green-50 text-green-800',
  worse: 'bg-red-50 text-red-800',
  same: 'bg-gray-50 text-gray-700',
}
const clock = (iso) => iso.slice(11, 16)

function Chip({ on, onClick, children }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${on ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700'}`}>
      {children}
    </button>
  )
}

// Organizer: move a show or close a gate, then look at the evening with and without it (useWhatIf.js)
export default function WhatIfSheet({ whatIf, onClose }) {
  const { t } = useI18n()
  const { options, gates, change, setChange, result, failed, index, setIndex, view, setView, moment, different, pct } = whatIf

  const show = options?.shows.find((s) => s.id === change?.show)
  const evacuation = result?.evacuation
  const red = result?.red_minutes
  const verdict = evacuation || red?.change > red?.plan ? 'worse' : red?.change < red?.plan ? 'better' : 'same'
  const crowded = different.filter((z) => z.more > 0).slice(0, 2)

  return (
    <Sheet onClose={onClose}>

      <h2 className="mb-3 pr-10 text-xl font-extrabold">{t('whatif.title')}</h2>

      {failed && <p className="mb-3 rounded-2xl bg-red-50 p-3 text-sm font-semibold text-red-700">{t('whatif.error')}</p>}
      {!failed && !moment && <p className="pb-3 text-sm text-gray-500">{t('whatif.loading')}</p>}

      {options && change && (
        <>
          {/* What changes */}
          <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {options.shows.map((s) => (
              <Chip key={s.id} on={s.id === change.show} onClick={() => setChange({ show: s.id, shift: s.shifts.includes(change.shift) ? change.shift : s.shifts.at(-1) })}>
                {s.name} · {clock(s.start)}
              </Chip>
            ))}
            {gates.map((g) => (
              <Chip key={g} on={g === change.close_gate} onClick={() => setChange({ close_gate: g })}>
                {t('whatif.close_gate', { gate: t(`zones.${g}`) })}
              </Chip>
            ))}
          </div>

          {show && (
            <div className="mb-3 flex gap-1 rounded-2xl bg-gray-100 p-1">
              {show.shifts.map((m) => (
                <button key={m} onClick={() => setChange({ show: show.id, shift: m })} aria-pressed={m === change.shift} className={`flex-1 rounded-xl px-1 py-2 text-xs font-bold transition-colors ${m === change.shift ? 'bg-white text-gray-900 shadow' : 'text-gray-600'}`}>
                  {t(m < 0 ? 'whatif.earlier' : 'whatif.later', { min: Math.abs(m) })}
                </button>
              ))}
            </div>
          )}
          {options.shows.length === 0 && <p className="mb-3 text-sm text-gray-500">{t('whatif.no_shows')}</p>}
        </>
      )}

      {moment && (
        <>
          {/* Result */}
          <div className={`mb-3 rounded-2xl p-3 text-sm ${VERDICTS[verdict]}`}>
            {evacuation ? (
              <>
                <div className="text-base font-extrabold">{t('whatif.evac', { plan: Math.round(evacuation.plan), change: Math.round(evacuation.change) })}</div>
                <div className="mt-1">{t('whatif.gate_note', { gate: t(`zones.${result.other_gate}`) })} {t('whatif.evac_note', { time: clock(moment.time), people: evacuation.people.toLocaleString('ro-RO'), target: evacuation.target })}</div>
              </>
            ) : (
              <>
                <div className="text-base font-extrabold">{t(`whatif.${verdict}`)}</div>
                <div>{t('whatif.red', red)}</div>
                <div className="mt-1.5 min-h-10">
                  <b>{t('whatif.at', { time: clock(moment.time) })}</b>{' '}
                  {crowded.length ? crowded.map((z) => `${t(`zones.${z.id}`)} ${pct(z.plan)} → ${pct(z.change)}`).join(', ') : t('whatif.small')}
                </div>
              </>
            )}
          </div>

          {/* Map: plan or change, at any moment */}
          {result.moments.length > 1 && (
            <label className="mb-2 flex items-center gap-3 text-sm font-bold tabular-nums text-gray-800">
              {clock(moment.time)}
              <input type="range" min={0} max={result.moments.length - 1} value={index} onChange={(e) => setIndex(Number(e.target.value))} className="w-full accent-violet-600" aria-label={t('whatif.at', { time: clock(moment.time) })} />
            </label>
          )}

          <div className="flex gap-1 rounded-2xl bg-gray-100 p-1">
            {['plan', 'change'].map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={v === view} className={`flex-1 rounded-xl px-2 py-2.5 text-sm font-bold transition-colors ${v !== view ? 'text-gray-600' : v === 'change' ? 'brand-gradient text-white shadow' : 'bg-white text-gray-900 shadow'}`}>
                {t(`whatif.${v}`)}
              </button>
            ))}
          </div>

          <p className="mt-2 text-xs text-gray-500">{t(evacuation ? 'whatif.sim' : 'whatif.note')}</p>
        </>
      )}

    </Sheet>
  )
}
