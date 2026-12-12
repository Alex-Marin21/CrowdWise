import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'
import { alertText } from './format.js'

// Alerts from GET /api/state (always the "now" state). Swipe down for the map.
export default function AlertsSheet({ state, standById, onClose, onAlertClick, onStandClick }) {
  const { t } = useI18n()
  const { dy, handlers } = useSwipe({ onDown: onClose })
  const zoneState = Object.fromEntries((state?.zones ?? []).map((z) => [z.id, z]))
  const alerts = state?.alerts ?? []
  const noQueue = (state?.queues ?? [])
    .filter((q) => standById[q.stand_id])
    .sort((a, b) => a.wait_minutes - b.wait_minutes)
    .slice(0, 3)

  return (
    <div
      className="sheet-in absolute inset-x-0 bottom-0 z-[1500] flex max-h-[88%] flex-col rounded-t-3xl bg-white shadow-2xl"
      style={{ transform: dy > 0 ? `translateY(${dy}px)` : undefined, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >
      <div {...handlers} className="cursor-grab px-5 pt-2 pb-3">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-gray-300" />
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">{t('alerts.title')}</h2>
          <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-bold text-red-600">{alerts.length}</span>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-5">
        {alerts.length === 0 && <p className="py-6 text-center text-gray-500">{t('alerts.empty')}</p>}
        {alerts.map((a, i) => {
          const now = a.type === 'overcrowded'
          return (
            <button
              key={`${a.zone_id}-${a.type}-${i}`}
              onClick={() => onAlertClick(a.zone_id)}
              className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left ${now ? 'bg-red-50' : 'bg-amber-50'}`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-white ${now ? 'bg-red-500' : 'bg-amber-500'}`}>
                {now ? '!' : '⏱'}
              </span>
              <span className="flex-1">
                <span className="block font-semibold text-gray-900">{alertText(t, a, zoneState[a.zone_id])}</span>
                {zoneState[a.zone_id] && (
                  <span className="text-sm text-gray-500">
                    {zoneState[a.zone_id].count.toLocaleString()} {t('zone.people')} · {t(`trend.${zoneState[a.zone_id].trend}`)}
                  </span>
                )}
              </span>
            </button>
          )
        })}

        {noQueue.length > 0 && (
          <>
            <h3 className="pt-3 text-sm font-bold text-gray-500 uppercase">{t('alerts.best_now')}</h3>
            {noQueue.map((q) => (
              <button
                key={q.stand_id}
                onClick={() => onStandClick(q.stand_id)}
                className="flex w-full items-center justify-between rounded-2xl bg-green-50 p-3 text-left"
              >
                <span>
                  <span className="block font-semibold">{standById[q.stand_id].name}</span>
                  <span className="text-sm text-gray-500">{t(`zones.${q.zone_id}`)}</span>
                </span>
                <span className="rounded-full bg-green-500 px-3 py-1 text-sm font-bold text-white">{q.wait_minutes} min</span>
              </button>
            ))}
          </>
        )}
      </div>

      <div className="px-5 pt-3">
        <button onClick={onClose} className="brand-gradient w-full rounded-2xl py-3.5 font-bold text-white">
          {t('alerts.open_map')}
        </button>
        <p className="mt-2 text-center text-xs text-gray-400">{t('alerts.swipe_down')}</p>
      </div>
    </div>
  )
}
