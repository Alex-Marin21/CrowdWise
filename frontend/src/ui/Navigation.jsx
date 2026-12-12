import { ArrowUp, Check, MapPin, Hourglass, Footprints, Clock, Zap, X, ShieldCheck } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { addMinutes, hhmm, walkMeters } from './format.js'
import Sheet from './Sheet.jsx'

const QUEUE_COLORS = {
  low: 'bg-green-50 text-green-700',
  medium: 'bg-amber-50 text-amber-700',
  high: 'bg-red-50 text-red-600'
}

// Approximate distance of the first route segment
function firstLegMeters(route) {
  const p = route.points
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

  let total = 0

  for (let i = 1; i < p.length; i++) {
    total += len(p[i - 1], p[i])
  }

  if (!total) return 0

  return walkMeters((route.walk_minutes * len(p[0], p[1])) / total)
}

// Individual navigation statistic
function NavStat({ icon: Icon, value, label, colors }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl p-3 ${colors}`}>
      <Icon size={20} strokeWidth={1.8} />
      <div className="text-base font-extrabold">{value}</div>
      <div className="text-xs opacity-80">{label}</div>
    </div>
  )
}

// Top navigation banner
export function NavBanner({ route, targetName, queueNote }) {
  const { t } = useI18n()

  if (!route) return null

  const sameZone = route.path.length < 2
  const next = route.path[1]

  return (
    <div className="absolute inset-x-0 top-0 z-[1000] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>

      <div className="brand-gradient rounded-3xl p-4 text-white shadow-xl">

        {/* Route direction */}
        <div className="flex items-center gap-3">

          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20">
            {sameZone ? <Check size={30} /> : <ArrowUp size={30} />}
          </div>

          <div className="min-w-0">
            <div className="text-2xl font-extrabold leading-tight">
              {sameZone
                ? t('nav.same_zone')
                : `≈ ${t('nav.head_to', { meters: Math.max(10, firstLegMeters(route)) })}`}
            </div>

            <div className="mt-1 text-sm opacity-90">
              {sameZone ? targetName : t('nav.toward', { zone: t(`zones.${next}`) })}
            </div>
          </div>

        </div>

        {/* Destination */}
        {!sameZone && (
          <div className="mt-3 flex items-center gap-2 border-t border-white/20 pt-3 text-sm font-semibold">
            <MapPin size={16} className="shrink-0" />
            {targetName}
          </div>
        )}

        {/* Queue information */}
        {queueNote && (
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold">
            <Hourglass size={14} className="shrink-0" />
            {queueNote}
          </div>
        )}

      </div>
    </div>
  )
}

// Bottom navigation panel
export function NavSheet({ route, stand, queue, saved, onStop }) {
  const { t } = useI18n()

  if (!route) return null

  const queueMin = queue?.wait_minutes ?? null
  const total = queueMin != null ? route.eta_minutes + queueMin : null
  const arrival = hhmm(addMinutes(route.time, route.eta_minutes))

  // Navigation to a stand
  if (stand) {
    return (
      <Sheet>

        {/* Saved time and arrival */}
        <div className="mb-3 flex items-center justify-between gap-2">

          {saved > 0 ? (
            <span className="flex items-center gap-1 rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700">
              <Zap size={14} />
              {t('nav.save', { minutes: saved })}
            </span>
          ) : (
            <span />
          )}

          <span className="flex items-center gap-1 text-xs text-gray-500">
            <Clock size={14} />
            {t('nav.arrival', { time: arrival })}
          </span>

        </div>

        {/* Destination information */}
        <h2 className="text-xl font-extrabold">
          {stand.name}
        </h2>

        <p className="mb-3 flex items-center gap-1 text-sm text-gray-500">
          <MapPin size={14} className="text-brand-purple" />
          {t(`zones.${stand.zone_id}`)}
        </p>

        {/* Time statistics */}
        <div className="mb-3 flex gap-2">

          <NavStat icon={Footprints} value={`${route.eta_minutes} min`} label={t('stand.walk')} colors="bg-violet-50 text-brand-purple" />

          <NavStat icon={Hourglass} value={queueMin != null ? `${queueMin} min` : '–'} label={t('stand.queue')} colors={QUEUE_COLORS[queue?.queue_level] ?? 'bg-gray-100 text-gray-500'} />

          <NavStat icon={Clock} value={total != null ? `${total} min` : '–'} label={t('stand.total')} colors="bg-violet-50 text-brand-purple" />

        </div>

        {/* End navigation */}
        <button onClick={onStop} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gray-900 py-3.5 text-sm font-bold text-white transition-transform active:scale-[0.98]">
          <X size={18} />
          {t('nav.done')}
        </button>

      </Sheet>
    )
  }

  // Navigation to a zone
  return (
    <Sheet>

      {/* Estimated duration and arrival */}
      <div className="mb-3 flex items-center justify-between gap-2">

        <div>
          <div className="text-3xl font-extrabold text-gray-900">
            {route.eta_minutes} min
          </div>

          <div className="mt-1 flex items-center gap-1 text-sm text-gray-500">
            <Footprints size={15} className="text-brand-purple" />
            ≈ {walkMeters(route.walk_minutes)} m
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-sm font-medium text-brand-purple">
          <Clock size={16} />
          {t('nav.arrival', { time: arrival })}
        </div>

      </div>

      {/* Route zones */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-2xl bg-gray-50 p-3 text-xs font-medium text-gray-600">
        <MapPin size={15} className="text-brand-purple" />
        {route.path.map((id) => t(`zones.${id}`)).join(' → ')}
      </div>

      {/* Avoided crowded areas */}
      {route.avoided?.length > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-2xl bg-green-50 p-3 text-green-700">

          <ShieldCheck size={20} className="shrink-0" />

          <div>
            <div className="text-sm font-bold">
              {t('nav.avoiding')}
            </div>

            <div className="mt-1 text-xs">
              {route.avoided.map((id) => t(`zones.${id}`)).join(', ')}
            </div>
          </div>

        </div>
      )}

      {/* Stop navigation */}
      <button onClick={onStop} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gray-900 py-3.5 text-sm font-bold text-white transition-transform active:scale-[0.98]">
        <X size={18} />
        {t('nav.stop')}
      </button>

    </Sheet>
  )
}