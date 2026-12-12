import { Footprints, Hourglass, Clock, Sparkles, Navigation, CircleCheck } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'

const QUEUE_COLORS = {
  low: 'bg-green-50 text-green-700',
  medium: 'bg-amber-50 text-amber-700',
  high: 'bg-red-50 text-red-600'
}

const QUEUE_DOTS = {
  low: 'bg-lvl-low',
  medium: 'bg-lvl-medium',
  high: 'bg-lvl-high'
}

// Individual statistic card
function StandStat({ icon: Icon, value, label, colors }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl p-3 ${colors}`}>
      <Icon size={20} strokeWidth={1.8} />
      <div className="text-base font-extrabold">{value}</div>
      <div className="text-xs opacity-80">{label}</div>
    </div>
  )
}

// Selected stand and faster alternatives
export default function StandSheet({ item, alternatives, onGo, onClose }) {
  const { t } = useI18n()

  if (!item) return null

  const { stand, queue, walk, total } = item
  const long = queue?.queue_level === 'high'

  return (
    <Sheet onClose={onClose}>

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

        <StandStat
          icon={Footprints}
          value={walk != null ? `${walk} min` : '…'}
          label={t('stand.walk')}
          colors="bg-violet-50 text-brand-purple"
        />

        <StandStat
          icon={Hourglass}
          value={queue ? `${queue.wait_minutes} min` : '–'}
          label={t('stand.queue')}
          colors={QUEUE_COLORS[queue?.queue_level] ?? 'bg-gray-100 text-gray-500'}
        />

        <StandStat
          icon={Clock}
          value={total != null ? `${total} min` : '…'}
          label={t('stand.total')}
          colors="bg-violet-50 text-brand-purple"
        />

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
        {t('stand.stay', { minutes: total ?? '…' })}
      </button>

    </Sheet>
  )
}