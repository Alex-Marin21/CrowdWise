import { Clock, Hourglass, Users } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

const MODES = ['now', 'same_tip', 'crowdwise']
const QUIET_BELOW = 20 // people moved by CrowdWise

// The same moment with no advice / the same tip for everyone / people spread by CrowdWise
export default function BalanceSheet({ data, mode, onMode, onClose }) {
  const { t } = useI18n()
  const { total_minutes, longest_wait, moved_people } = data[mode]

  // green or red only when it differs from now
  const tone = (value, now) => (value < now ? 'green' : value > now ? 'red' : 'gray')

  return (
    <Sheet onClose={onClose}>

      <h2 className="mb-3 pr-10 text-xl font-extrabold">{t('balance.title')}</h2>

      <div className="mb-3 flex gap-1 rounded-2xl bg-gray-100 p-1">
        {MODES.map((m) => (
          <button key={m} onClick={() => onMode(m)} aria-pressed={m === mode} className={`flex-1 rounded-xl px-2 py-2.5 text-sm font-bold transition-colors ${m !== mode ? 'text-gray-600' : m === 'crowdwise' ? 'brand-gradient text-white shadow' : 'bg-white text-gray-900 shadow'}`}>
            {t(`balance.mode_${m}`)}
          </button>
        ))}
      </div>

      <div className="mb-3 flex gap-2">
        <Stat icon={Hourglass} value={`${longest_wait} min`} label={t('balance.longest')} tone={tone(longest_wait, data.now.longest_wait)} />
        <Stat icon={Clock} value={`${total_minutes} min`} label={t('balance.total')} tone={tone(total_minutes, data.now.total_minutes)} />
        <Stat icon={Users} value={moved_people} label={t('balance.moved')} />
      </div>

      <p className="text-sm font-semibold text-gray-800">
        {t(data.crowdwise.moved_people < QUIET_BELOW ? 'balance.quiet' : `balance.text_${mode}`)}
      </p>

      <p className="mt-1 text-xs text-gray-500">
        {t('balance.note', { time: data.time.slice(11, 16), pct: Math.round(data.app_share * 100) })}
      </p>

    </Sheet>
  )
}
