import { MINUTES_AHEAD } from '../api.js'
import { useI18n } from '../i18n/I18nContext.jsx'

// Now / +15 / +30 / +60 → minutes_ahead
export default function TimeSlider({ value, onChange }) {
  const { t } = useI18n()
  return (
    <div className="flex rounded-full bg-gray-100 p-1">
      {MINUTES_AHEAD.map((m) => (
        <button
          key={m}
          onClick={() => onChange(m)}
          className={`flex-1 rounded-full py-1.5 text-sm font-semibold transition ${value === m ? 'bg-white text-gray-900 shadow' : 'text-gray-500'}`}
        >
          {m === 0 ? t('time.now') : `+${m}`}
        </button>
      ))}
    </div>
  )
}
