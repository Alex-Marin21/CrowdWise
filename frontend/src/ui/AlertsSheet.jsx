import { TriangleAlert, Clock, Zap, Map, ChevronRight, ShieldCheck } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'
import { alertText } from './format.js'

export default function AlertsSheet({ state, standById, onClose, onAlertClick, onStandClick }) {
  const { t } = useI18n()
  const { dy, handlers } = useSwipe({ onDown: onClose })

  const zoneState = Object.fromEntries((state?.zones ?? []).map((z) => [z.id, z]))
  const alerts = state?.alerts ?? []

  const currentAlerts = alerts.filter((a) => a.type === 'overcrowded')
  const predictedAlerts = alerts.filter((a) => a.type !== 'overcrowded')

  const noQueue = (state?.queues ?? [])
    .filter((q) => standById[q.stand_id])
    .sort((a, b) => a.wait_minutes - b.wait_minutes)
    .slice(0, 3)

  const renderAlert = (a, i) => {
    const now = a.type === 'overcrowded'
    const zone = zoneState[a.zone_id]
    const Icon = now ? TriangleAlert : Clock

    return (
      <button
        key={`${a.zone_id}-${a.type}-${i}`}
        onClick={() => onAlertClick(a.zone_id)}
        className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
          now
            ? 'border-red-100 bg-red-50 hover:bg-red-100'
            : 'border-amber-100 bg-amber-50 hover:bg-amber-100'
        }`}
      >
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
          now ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'
        }`}>
          <Icon size={21} />
        </span>

        <span className="min-w-0 flex-1">
          <span className={`block text-sm font-bold ${now ? 'text-red-700' : 'text-amber-700'}`}>
            {alertText(t, a, zone)}
          </span>

          {now && zone?.count != null && (
            <span className="mt-1 block text-xs text-gray-500">
              {zone.count.toLocaleString()} {t('zone.people')} · {t(`trend.${zone.trend}`)}
            </span>
          )}
        </span>

        <ChevronRight size={17} className={now ? 'shrink-0 text-red-400' : 'shrink-0 text-amber-500'} />
      </button>
    )
  }

  return (
    <div
      className="crowdwise-side-panel sheet-in absolute inset-x-0 bottom-0 z-[1500] flex max-h-[88%] flex-col rounded-t-3xl bg-white shadow-2xl"
      style={{ transform: dy > 0 ? `translateY(${dy}px)` : undefined, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >

      {/* Alerts header */}
      <div {...handlers} className="shrink-0 cursor-grab select-none px-5 pt-2 pb-3">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-gray-300" />

        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">
            {t('alerts.title')}
          </h2>

          <span className={`rounded-full px-3 py-1 text-sm font-bold ${
            alerts.length > 0 ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'
          }`}>
            {alerts.length}
          </span>
        </div>
      </div>

      {/* Scrollable alerts content */}
      <div className="crowdwise-sheet-content min-h-0 flex-1 space-y-3 overflow-y-auto px-5">

        {alerts.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-green-50 p-5 text-center text-green-700">
            <ShieldCheck size={30} />
            <p className="text-sm font-semibold">{t('alerts.empty')}</p>
          </div>
        )}

        {currentAlerts.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-gray-500 uppercase">
              {t('alerts.current')}
            </h3>

            {currentAlerts.map(renderAlert)}
          </div>
        )}

        {predictedAlerts.length > 0 && (
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-bold tracking-wide text-gray-500 uppercase">
              {t('alerts.predicted')}
            </h3>

            {predictedAlerts.map(renderAlert)}
          </div>
        )}

        {noQueue.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-green-600" />

              <h3 className="text-xs font-bold tracking-wide text-gray-500 uppercase">
                {t('alerts.best_now')}
              </h3>
            </div>

            {noQueue.map((q) => (
              <button
                key={q.stand_id}
                onClick={() => onStandClick(q.stand_id)}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-green-100 bg-green-50 p-3 text-left transition hover:bg-green-100 active:scale-[0.98]"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-gray-900">
                    {standById[q.stand_id].name}
                  </span>

                  <span className="text-xs text-gray-500">
                    {t(`zones.${q.zone_id}`)}
                  </span>
                </span>

                <span className="shrink-0 rounded-full bg-green-100 px-3 py-1 text-sm font-bold text-green-700">
                  {q.wait_minutes} min
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Fixed bottom actions */}
      <div className="shrink-0 px-5 pt-4">
        <button onClick={onClose} className="brand-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg transition active:scale-[0.98]">
          <Map size={19} />
          {t('alerts.open_map')}
        </button>

        <p className="mt-2 text-center text-xs text-gray-400">
          {t('alerts.swipe_down')}
        </p>
      </div>

    </div>
  )
}