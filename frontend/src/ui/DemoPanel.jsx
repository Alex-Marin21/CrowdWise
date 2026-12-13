import { useState } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import { USE_MOCK } from '../api.js'
import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'

const PRESETS = ['22:05', '23:20', '00:30', '02:40']

// Seconds from `iso` to `clock` ("00:30") in the same evening; after midnight still counts as that evening.
function secondsTo(iso, clock) {
  const minutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number)
    return (h < 6 ? h + 24 : h) * 60 + m
  }
  return (minutes(clock) - minutes(iso.slice(11, 16))) * 60 - Number(iso.slice(17, 19))
}

// Hidden panel for the presenter: other hour, rain or incident without waiting for the replay
export default function DemoPanel({ time, raining, demo, onChange, onIncident, onClose }) {
  const { t } = useI18n()
  const [clock, setClock] = useState('')

  const disabled = USE_MOCK || !time
  const jump = (to) => {
    // a shower started by hand belongs to the old hour
    const rain = demo.rain === 'off' ? 'off' : undefined
    onChange({ offset: demo.offset + secondsTo(time, to), rain })
  }
  const rainMode = !demo.rain ? 'auto' : demo.rain === 'off' ? 'off' : 'now'
  const setRain = (mode) => onChange({ ...demo, rain: { auto: undefined, now: time, off: 'off' }[mode] })
  const open = clock >= '21:00' || (clock && clock < '04:00') // the replay runs 21:00 to 04:00

  return (
    <Sheet onClose={onClose}>

      <h2 className="pr-10 text-xl font-extrabold">{t('demo.title')}</h2>
      <p className="mb-3 text-sm tabular-nums text-gray-500">
        {time && t('demo.now', { time: time.slice(11, 16) })}{raining && ` · ${t('demo.raining')}`}
      </p>

      {USE_MOCK && <p className="mb-3 text-sm font-semibold text-red-700">{t('demo.mock')}</p>}

      <fieldset disabled={disabled} className="disabled:opacity-40">

        {/* Hour */}
        <div className="mb-1.5 text-sm font-bold">{t('demo.jump')}</div>
        <div className="mb-2 grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button key={p} onClick={() => jump(p)} className="rounded-xl bg-violet-50 px-3 py-2 text-left transition-transform active:scale-95">
              <span className="block font-extrabold tabular-nums text-violet-900">{p}</span>
              <span className="block text-xs text-violet-700">{t(`demo.at_${p.replace(':', '')}`)}</span>
            </button>
          ))}
        </div>
        <form className="mb-3 flex gap-2" onSubmit={(e) => {
          e.preventDefault()
          if (open) jump(clock)
        }}>
          <input type="time" value={clock} onChange={(e) => setClock(e.target.value)} aria-label={t('demo.jump')} className="min-w-0 flex-1 rounded-xl bg-gray-100 px-3 py-2 text-base font-semibold" />
          <button type="submit" disabled={!open} className="rounded-xl bg-gray-900 px-5 py-2 text-sm font-bold text-white disabled:opacity-40">{t('demo.go')}</button>
        </form>

        {/* Rain */}
        <div className="mb-1.5 text-sm font-bold">{t('demo.rain')}</div>
        <div className="mb-3 flex gap-1 rounded-2xl bg-gray-100 p-1">
          {['auto', 'now', 'off'].map((m) => (
            <button key={m} onClick={() => setRain(m)} aria-pressed={m === rainMode} className={`flex-1 rounded-xl px-1 py-2 text-sm font-bold transition-colors ${m === rainMode ? 'bg-white text-gray-900 shadow' : 'text-gray-600'}`}>
              {t(`demo.rain_${m}`)}
            </button>
          ))}
        </div>

      </fieldset>

      <div className="flex gap-2">
        <button onClick={onIncident} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-700 px-3 py-3 text-sm font-bold text-white transition-transform active:scale-95">
          <TriangleAlert size={18} />
          {t('demo.incident')}
        </button>
        <button onClick={() => onChange({ offset: 0 })} disabled={disabled} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gray-100 px-3 py-3 text-sm font-bold text-gray-700 transition-transform active:scale-95 disabled:opacity-40">
          <RotateCcw size={18} />
          {t('demo.reset')}
        </button>
      </div>

      <p className="mt-2 text-xs text-gray-500">{t('demo.note')}</p>

    </Sheet>
  )
}
