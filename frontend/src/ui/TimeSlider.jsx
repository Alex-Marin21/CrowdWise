import { Clock } from 'lucide-react'
import { MINUTES_AHEAD } from '../api.js'
import { useI18n } from '../i18n/I18nContext.jsx'

export default function TimeSlider({ value, onChange }) {
  const { t } = useI18n()

  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-700">
        <Clock size={16} className="text-brand-purple" />
        {t('time.title')}
      </div>

      <div className="flex gap-1 rounded-full bg-violet-50 p-1">
        {MINUTES_AHEAD.map((m) => (
          <button
            key={m}
            onClick={() => onChange(m)}
            aria-pressed={value === m}
            className={`flex-1 rounded-full py-2 text-sm font-semibold transition-all active:scale-95 ${value === m ? 'brand-gradient text-white shadow-sm' : 'text-gray-500 hover:bg-violet-100'}`}
          >
            {m === 0 ? t('time.now') : `+${m} min`}
          </button>
        ))}
      </div>
    </div>
  )
}