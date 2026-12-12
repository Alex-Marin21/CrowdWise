import { useI18n } from '../i18n/I18nContext.jsx'
import { LEVEL_COLOR } from './format.js'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

// Details for one zone (tap on the map): count, density, level, trend, wait.
export default function ZoneSheet({ zoneState, isPrediction, onGo, onClose }) {
  const { t } = useI18n()
  if (!zoneState) return null
  const z = zoneState
  return (
    <Sheet onClose={onClose}>
      <div className="mb-1 flex items-center gap-2 pr-10">
        <span className="h-3 w-3 rounded-full" style={{ background: LEVEL_COLOR[z.level] }} />
        <h2 className="text-xl font-extrabold">{t(`zones.${z.id}`)}</h2>
      </div>
      <p className="mb-3 text-sm text-gray-500">
        {t(`level.${z.level}`)} · {t(`trend.${z.trend}`)}
        {isPrediction && ' · ~'}
      </p>
      <div className="mb-3 flex gap-2">
        <Stat value={z.count.toLocaleString()} label={t('zone.people')} />
        <Stat value={`${Math.round(z.density * 100)}%`} label={t('zone.full')} tone={z.level === 'high' ? 'red' : z.level === 'low' ? 'green' : 'gray'} />
        {z.wait_minutes != null && <Stat value={`${z.wait_minutes} min`} label={t('stand.queue')} />}
      </div>
      <button onClick={onGo} className="brand-gradient w-full rounded-2xl py-3.5 font-bold text-white">
        {t('zone.take_me')}
      </button>
    </Sheet>
  )
}
