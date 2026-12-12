import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'
import Stat from './Stat.jsx'

// v2-2 "Coadă mare → alternative": one stand + faster options nearby.
export default function StandSheet({ item, alternatives, onGo, onClose }) {
  const { t } = useI18n()
  if (!item) return null
  const { stand, queue, walk, total } = item
  const long = queue?.queue_level === 'high'

  return (
    <Sheet onClose={onClose}>
      <h2 className="pr-10 text-xl font-extrabold">{stand.name}</h2>
      <p className={`mb-3 text-sm font-semibold ${long ? 'text-red-600' : 'text-gray-500'}`}>
        {t(`zones.${stand.zone_id}`)}
        {long && ` · ${t('stand.queue_long')}`}
      </p>
      <div className="mb-3 flex gap-2">
        <Stat value={walk != null ? `${walk} min` : '…'} label={t('stand.walk')} />
        <Stat value={queue ? `${queue.wait_minutes} min` : '–'} label={t('stand.queue')} tone={long ? 'red' : 'gray'} />
        <Stat value={total != null ? `${total} min` : '…'} label={t('stand.total')} />
      </div>

      {alternatives.length > 0 ? (
        <div className="mb-3 rounded-2xl bg-violet-50 p-3">
          <p className="mb-2 text-sm font-bold text-violet-800">⚡ {t('stand.faster')}</p>
          {alternatives.map((a) => (
            <div key={a.stand.id} className="flex items-center justify-between border-t border-violet-100 py-2 first:border-0">
              <div>
                <div className="font-semibold">
                  {a.stand.name} · <span className="font-normal text-gray-500">{t(`zones.${a.stand.zone_id}`)}</span>
                </div>
                <div className="text-xs text-gray-500">
                  {a.queue.wait_minutes} min {t('stand.queue')} + {a.walk} min {t('stand.walk')} = {a.total} min
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-green-600">{t('stand.save', { minutes: a.save })}</div>
                <button onClick={() => onGo(a.stand.id, a.save)} className="brand-gradient mt-1 rounded-full px-3 py-1 text-sm font-bold text-white">
                  {t('stand.take_me')}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        total != null && <p className="mb-3 text-sm text-gray-500">✅ {t('stand.no_faster')}</p>
      )}

      <button onClick={() => onGo(stand.id, 0)} className="w-full rounded-2xl bg-gray-100 py-3 text-sm font-semibold text-gray-700">
        {t('stand.stay', { minutes: total ?? '…' })}
      </button>
    </Sheet>
  )
}
