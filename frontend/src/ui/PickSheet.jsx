import { Store, Mic, ChevronRight, Sparkles, LoaderCircle, SearchX } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { LEVEL_COLOR } from './format.js'
import Sheet from './Sheet.jsx'

const LEVEL_BACKGROUND = {
  low: 'bg-green-50',
  medium: 'bg-amber-50',
  high: 'bg-red-50'
}

// List of recommended stands and stages
export default function PickSheet({ title, items, loading, onPick, onClose }) {
  const { t } = useI18n()

  return (
    <Sheet onClose={onClose}>

      <h2 className="mb-3 pr-10 text-xl font-extrabold">
        {title}
      </h2>

      {/* Loading state */}
      {loading && (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-gray-500">
          <LoaderCircle size={20} className="animate-spin text-brand-purple" />
          {t('pick.loading')}
        </div>
      )}

      {/* Empty state */}
      {!loading && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-gray-50 py-6 text-center">
          <SearchX size={28} className="text-gray-400" />
          <p className="text-sm text-gray-500">
            {t('pick.empty')}
          </p>
        </div>
      )}

      {/* Recommendation list */}
      <div className="max-h-[45vh] space-y-2 overflow-y-auto pb-2">

        {items.map((it, i) => {
          const Icon = it.zoneId ? Mic : Store
          const color = LEVEL_COLOR[it.level] ?? '#6b7280'
          const background = LEVEL_BACKGROUND[it.level] ?? 'bg-gray-100'

          return (
            <button
              key={it.key}
              onClick={() => onPick(it)}
              className={`w-full rounded-2xl border p-3 text-left shadow-sm transition-all active:scale-[0.98] ${i === 0 ? 'border-violet-200 bg-violet-50/50' : 'border-gray-100 bg-white hover:bg-gray-50'}`}
            >

              {/* Recommended option */}
              {i === 0 && (
                <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-1 text-[11px] font-bold text-brand-purple">
                  <Sparkles size={12} />
                  {t('pick.recommended')}
                </div>
              )}

              <div className="flex items-center gap-3">

                {/* Category icon */}
                <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${background}`} style={{ color }}>
                  <Icon size={22} strokeWidth={1.8} />
                </div>

                {/* Name and details */}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-gray-900">
                    {it.title}
                  </div>
                  <div className="mt-1 text-xs leading-relaxed text-gray-500">
                    {it.sub}
                  </div>
                </div>

                {/* Estimated time */}
                <div className={`shrink-0 rounded-xl px-2.5 py-2 text-center ${background}`} style={{ color }}>
                  <div className="text-base font-extrabold">
                    {it.right}
                  </div>
                  <div className="text-[10px] font-medium">
                    {t(it.zoneId ? 'stand.walk' : 'stand.total')}
                  </div>
                </div>

                <ChevronRight size={16} className="shrink-0 text-gray-400" />

              </div>
            </button>
          )
        })}

      </div>
    </Sheet>
  )
}