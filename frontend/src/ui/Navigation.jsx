import { useI18n } from '../i18n/I18nContext.jsx'
import { addMinutes, hhmm, walkMeters } from './format.js'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

// meters of the first leg ≈ share of the drawn line × whole walk
function firstLegMeters(route) {
  const p = route.points
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  let total = 0
  for (let i = 1; i < p.length; i++) total += len(p[i - 1], p[i])
  if (!total) return 0
  return walkMeters((route.walk_minutes * len(p[0], p[1])) / total)
}

// v2-3 / v2-4: gradient banner on top with the next step.
export function NavBanner({ route, targetName, queueNote }) {
  const { t } = useI18n()
  if (!route) return null
  const arrived = route.path.length < 2
  const next = route.path[1]
  return (
    <div className="absolute inset-x-0 top-0 z-[1000] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
      <div className="brand-gradient rounded-3xl p-4 text-white shadow-xl">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/20 text-2xl">{arrived ? '✓' : '↑'}</span>
          <div>
            <div className="text-2xl font-extrabold leading-none">
              {arrived ? t('nav.arrived') : t('nav.head_to', { meters: Math.max(10, firstLegMeters(route)) })}
            </div>
            <div className="mt-1 text-sm opacity-90">{arrived ? targetName : t('nav.toward', { zone: t(`zones.${next}`) })}</div>
          </div>
        </div>
        {queueNote && <div className="mt-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">{queueNote}</div>}
      </div>
    </div>
  )
}

// Bottom card while navigating. If a stand is given it shows walk + queue.
export function NavSheet({ route, stand, queue, saved, onStop }) {
  const { t } = useI18n()
  if (!route) return null
  const queueMin = queue?.wait_minutes ?? 0
  const total = route.eta_minutes + queueMin
  const arrival = hhmm(addMinutes(route.time, route.eta_minutes))

  if (stand) {
    return (
      <Sheet>
        <div className="mb-2 flex items-center justify-between">
          {saved > 0 ? (
            <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-bold text-green-700">⚡ {t('nav.save', { minutes: saved })}</span>
          ) : (
            <span />
          )}
          <span className="text-sm text-gray-500">{t('nav.arrival', { time: arrival })}</span>
        </div>
        <h2 className="mb-3 text-xl font-extrabold">
          {stand.name} · <span className="font-semibold text-gray-500">{t(`zones.${stand.zone_id}`)}</span>
        </h2>
        <div className="flex items-center gap-2">
          <Stat value={`${route.eta_minutes} min`} label={t('stand.walk')} />
          <Stat value={`${queueMin} min`} label={t('stand.queue')} />
          <Stat value={`${total} min`} label={t('stand.total')} tone="pink" />
          <button onClick={onStop} className="rounded-2xl bg-gray-900 px-4 py-4 font-bold text-white">
            ✕ {t('nav.done')}
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet>
      <div className="flex items-end justify-between">
        <div>
          <span className="text-3xl font-extrabold">{route.eta_minutes} min</span>
          <span className="ml-2 text-gray-500">· {walkMeters(route.walk_minutes)} m</span>
        </div>
        <span className="text-sm text-gray-500">{t('nav.arrival', { time: arrival })}</span>
      </div>
      <p className="mt-1 mb-3 text-sm text-gray-500">{route.path.map((id) => t(`zones.${id}`)).join(' → ')}</p>
      <div className="flex items-center justify-between gap-2">
        {route.avoided?.length > 0 ? (
          <span className="rounded-full bg-green-50 px-3 py-1.5 text-sm font-bold text-green-700">✓ {t('nav.avoiding')}</span>
        ) : (
          <span />
        )}
        <button onClick={onStop} className="rounded-2xl bg-gray-900 px-5 py-3 font-bold text-white">
          ■ {t('nav.stop')}
        </button>
      </div>
    </Sheet>
  )
}
