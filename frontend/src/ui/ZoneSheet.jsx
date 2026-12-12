import { useState } from 'react'
import { Users, Clock, Route, TriangleAlert, Activity, TrendingUp, TrendingDown, Minus, ChevronUp } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'
import Sheet from './Sheet.jsx'

const LEVEL_STYLES = {
  low: {
    card: 'bg-green-50 border-green-100',
    text: 'text-green-700',
    track: 'bg-green-100',
    bar: 'bg-green-500',
  },
  medium: {
    card: 'bg-amber-50 border-amber-100',
    text: 'text-amber-700',
    track: 'bg-amber-100',
    bar: 'bg-amber-500',
  },
  high: {
    card: 'bg-red-50 border-red-100',
    text: 'text-red-700',
    track: 'bg-red-100',
    bar: 'bg-red-500',
  },
}

const TREND_ICONS = {
  up: TrendingUp,
  down: TrendingDown,
  stable: Minus,
}

export default function ZoneSheet({ zoneState, isPrediction, onGo, onClose }) {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useState(false)

  const { dy, handlers } = useSwipe({
    onUp: () => setCollapsed(false),
    threshold: 35,
  })

  if (!zoneState) return null

  const z = zoneState
  const percentage = Math.round(z.density * 100)
  const colors = LEVEL_STYLES[z.level] ?? LEVEL_STYLES.medium
  const TrendIcon = TREND_ICONS[z.trend] ?? Activity

  // Collapsed panel — keep the route preview visible
  if (collapsed) {
    return (
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] flex justify-center"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
      >
        <button
          {...handlers}
          onClick={() => setCollapsed(false)}
          style={{ ...handlers.style, transform: `translateY(${Math.min(0, dy)}px)` }}
          className="pointer-events-auto flex cursor-grab select-none items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-brand-purple shadow-lg active:cursor-grabbing"
          aria-expanded={false}
        >
          <ChevronUp size={18} />
          {t('nav.show_details')}
        </button>
      </div>
    )
  }

  return (
    <Sheet onClose={onClose} onSwipeDown={() => setCollapsed(true)}>

      {/* Zone information */}
      <div className="mb-3 pr-10">
        <h2 className="text-xl font-extrabold text-gray-900">
          {t(`zones.${z.id}`)}
        </h2>

        <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-gray-500">
          {isPrediction ? (
            <Clock size={13} className="text-brand-purple" />
          ) : (
            <span className="h-2 w-2 rounded-full bg-green-500" />
          )}

          {t(isPrediction ? 'zone.prediction' : 'zone.current')}
        </div>
      </div>

      {/* Occupancy card */}
      <div className={`mb-3 rounded-2xl border p-4 ${colors.card}`}>
        <div className={`flex items-center gap-2 text-sm font-bold ${colors.text}`}>
          {z.level === 'high' ? <TriangleAlert size={18} /> : <Activity size={18} />}
          {t(`level.${z.level}`)}
        </div>

        <div className="mt-2 flex items-end justify-between">
          <span className={`text-4xl font-extrabold ${colors.text}`}>
            {percentage}%
          </span>

          <span className="text-xs font-medium text-gray-500">
            {t('zone.occupancy')}
          </span>
        </div>

        <div className={`mt-3 h-2.5 overflow-hidden rounded-full ${colors.track}`}>
          <div
            className={`h-full rounded-full transition-all duration-500 ${colors.bar}`}
            style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
          />
        </div>
      </div>

      {/* Zone statistics */}
      <div className="mb-3 grid grid-cols-2 gap-2">

        <div className="rounded-2xl bg-violet-50 p-3">
          <Users size={20} className="mb-2 text-brand-purple" />

          <div className="text-xl font-extrabold text-gray-900">
            {z.count?.toLocaleString() ?? '—'}
          </div>

          <div className="text-xs text-gray-500">
            {t('zone.estimated_people')}
          </div>
        </div>

        <div className="rounded-2xl bg-violet-50 p-3">
          <TrendIcon size={20} className="mb-2 text-brand-purple" />

          <div className="text-lg font-extrabold capitalize text-gray-900">
            {t(`trend.${z.trend}`)}
          </div>

          <div className="text-xs text-gray-500">
            {t('zone.trend')}
          </div>
        </div>

        {z.wait_minutes != null && (
          <div className="col-span-2 flex items-center gap-3 rounded-2xl bg-violet-50 p-3">
            <Clock size={21} className="text-brand-purple" />

            <span className="flex-1 text-sm font-medium text-gray-600">
              {t('stand.queue')}
            </span>

            <span className="font-extrabold text-gray-900">
              {z.wait_minutes} min
            </span>
          </div>
        )}

      </div>

      {/* Crowded area warning */}
      {z.level === 'high' && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-red-600" />

          <p className="text-xs font-medium leading-relaxed text-red-700">
            {t(isPrediction ? 'zone.predicted_warning' : 'zone.crowded_warning')}
          </p>
        </div>
      )}

      {/* Start navigation */}
      <button
        onClick={onGo}
        className="brand-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg transition active:scale-[0.98]"
      >
        <Route size={20} />
        {t('zone.take_me')}
      </button>

    </Sheet>
  )
}