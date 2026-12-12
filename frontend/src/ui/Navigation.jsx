import { useState } from 'react'
import { ArrowUp, Check, MapPin, Hourglass, Footprints, Clock, Zap, X, ShieldCheck, ChevronUp } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { addMinutes, hhmm, walkMeters } from './format.js'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

const QUEUE_TONES = {
  low: 'green',
  medium: 'amber',
  high: 'red',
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

// Top navigation banner
export function NavBanner({ route, targetName, queueNote }) {
  const { t } = useI18n()

  if (!route) return null

  const sameZone = route.path.length < 2
  const next = route.path[1]

  return (
    <div className="crowdwise-nav-banner absolute inset-x-0 top-0 z-[1000] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>

      <div className="crowdwise-nav-card brand-gradient rounded-3xl p-4 text-white shadow-xl">

        {/* Route direction */}
        <div className="flex items-center gap-3">

          <div className="crowdwise-nav-icon grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20">
            {sameZone ? <Check size={30} /> : <ArrowUp size={30} />}
          </div>

          <div className="min-w-0">
            <div className="crowdwise-nav-distance text-2xl font-extrabold leading-tight">
              {sameZone
                ? t('nav.same_zone')
                : `≈ ${t('nav.head_to', { meters: Math.max(10, firstLegMeters(route)) })}`}
            </div>

            <div className="crowdwise-nav-direction mt-1 text-sm opacity-90">
              {sameZone ? targetName : t('nav.toward', { zone: t(`zones.${next}`) })}
            </div>
          </div>

        </div>

        {/* Destination */}
        {!sameZone && (
          <div className="crowdwise-nav-destination mt-3 flex items-center gap-2 border-t border-white/20 pt-3 text-sm font-semibold">
            <MapPin size={16} className="shrink-0" />
            {targetName}
          </div>
        )}

        {/* Queue information */}
        {queueNote && (
          <div className="crowdwise-nav-queue mt-2 flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold">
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
  const [collapsed, setCollapsed] = useState(false)

  if (!route) return null

  // Reopen the navigation panel
  if (collapsed) {
    return (
      <button onClick={() => setCollapsed(false)} className="absolute left-1/2 z-[1000] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-white px-5 py-3 text-sm font-bold text-brand-purple shadow-lg transition active:scale-95" style={{ bottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <ChevronUp size={20} />
        {t('nav.show_details')}
      </button>
    )
  }

  const queueMin = queue?.wait_minutes ?? null
  const total = queueMin != null ? route.eta_minutes + queueMin : null
  const arrival = hhmm(addMinutes(route.time, route.eta_minutes))

  // Navigation to a stand
  if (stand) {
    return (
      <Sheet onClose={() => setCollapsed(true)}>

        {/* Saved time and arrival */}
        <div className="crowdwise-nav-summary mb-3 flex items-center justify-between gap-2 pr-10">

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

          <Stat icon={Footprints} value={`${route.eta_minutes} min`} label={t('stand.walk')} />

          <Stat icon={Hourglass} value={queueMin != null ? `${queueMin} min` : '–'} label={t('stand.queue')} tone={QUEUE_TONES[queue?.queue_level] ?? 'gray'} />

          <Stat icon={Clock} value={total != null ? `${total} min` : '–'} label={t('stand.total')} tone="purple" />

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
    <Sheet onClose={() => setCollapsed(true)}>

      {/* Estimated duration and arrival */}
      <div className="crowdwise-nav-summary mb-3 flex items-center justify-between gap-2 pr-10">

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