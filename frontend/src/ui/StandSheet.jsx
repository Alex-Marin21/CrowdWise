import { useState } from 'react'
import { Footprints, Hourglass, Clock, Sparkles, Navigation, CircleCheck, ChevronUp } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

const QUEUE_TONES = {
  low: 'green',
  medium: 'amber',
  high: 'red',
}

const QUEUE_DOTS = {
  low: 'bg-lvl-low',
  medium: 'bg-lvl-medium',
  high: 'bg-lvl-high',
}

// Selected stand and faster alternatives
export default function StandSheet({ item, alternatives, onGo, onClose }) {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useState(false)

  const { dy, handlers } = useSwipe({
    onUp: () => setCollapsed(false),
    threshold: 35,
  })

  if (!item) return null

  const { stand, queue, walk, total } = item
  const long = queue?.queue_level === 'high'

  // Collapsed stand details
  if (collapsed) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] flex justify-center" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>

        <button
          {...handlers}
          onClick={() => setCollapsed(false)}
          style={{ ...handlers.style, transform: `translateY(${Math.min(0, dy)}px)` }}
          className="brand-gradient pointer-events-auto flex cursor-grab select-none items-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-white shadow-lg active:cursor-grabbing"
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

      {/* Stand information */}
      <h2 className="pr-10 text-xl font-extrabold">
        {stand.name}
      </h2>

      <p className={`mb-3 flex items-center gap-2 text-sm font-semibold ${long ? 'text-red-600' : 'text-gray-500'}`}>
        {queue && (
          <span className={`h-2 w-2 shrink-0 rounded-full ${QUEUE_DOTS[queue.queue_level] ?? 'bg-gray-400'}`} />
        )}
        {t(`zones.${stand.zone_id}`)}
        {long && ` · ${t('stand.queue_long')}`}
      </p>

      {/* Time statistics */}
      <div className="mb-3 flex gap-2">

        <Stat icon={Footprints} value={walk != null ? `${walk} min` : '…'} label={t('stand.walk')} />

        <Stat icon={Hourglass} value={queue ? `${queue.wait_minutes} min` : '–'} label={t('stand.queue')} tone={QUEUE_TONES[queue?.queue_level] ?? 'gray'} />

        <Stat icon={Clock} value={total != null ? `${total} min` : '…'} label={t('stand.total')} tone="purple" />

      </div>

      {/* Faster alternatives */}
      {alternatives.length > 0 ? (
        <div className="mb-3 rounded-2xl bg-violet-50 p-3">

          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-violet-800">
            <Sparkles size={18} />
            {t('stand.faster')}
          </div>

          <div className="flex flex-col gap-2">
            {alternatives.map((a) => (
              <div key={a.stand.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 shadow-sm">

                <div className="min-w-0">
                  <div className="font-bold text-gray-900">
                    {a.stand.name}
                  </div>

                  <div className="mt-0.5 text-xs text-gray-500">
                    {t(`zones.${a.stand.zone_id}`)}
                  </div>

                  <div className="mt-1 text-xs text-gray-500">
                    {a.queue.wait_minutes} min {t('stand.queue')} + {a.walk} min {t('stand.walk')} = {a.total} min
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">

                  <div className="rounded-full bg-green-50 px-2 py-1 text-xs font-bold text-green-700">
                    {t('stand.save', { minutes: a.save })}
                  </div>

                  <button
                    onClick={() => onGo(a.stand.id, a.save)}
                    className="brand-gradient flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-white transition-transform active:scale-95"
                  >
                    <Navigation size={13} />
                    {t('stand.take_me')}
                  </button>

                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        total != null && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-700">
            <CircleCheck size={18} className="shrink-0" />
            {t('stand.no_faster')}
          </div>
        )
      )}

      {/* Keep the original destination */}
      <button
        onClick={() => onGo(stand.id, 0)}
        className="w-full rounded-2xl bg-gray-100 py-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-200 active:scale-[0.98]"
      >
        {t('zone.take_me')}
      </button>

    </Sheet>
  )
}