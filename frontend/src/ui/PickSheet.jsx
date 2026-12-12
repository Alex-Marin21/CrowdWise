import { useI18n } from '../i18n/I18nContext.jsx'
import { LEVEL_COLOR } from './format.js'
import Sheet from './Sheet.jsx'

// Simple list: "Eat with no queue" and "Take me to a stage".
export default function PickSheet({ title, items, loading, onPick, onClose }) {
  const { t } = useI18n()
  return (
    <Sheet onClose={onClose}>
      <h2 className="mb-3 pr-10 text-xl font-extrabold">{title}</h2>
      {loading && <p className="py-4 text-center text-sm text-gray-500">{t('pick.loading')}</p>}
      <div className="max-h-[45vh] space-y-2 overflow-y-auto pb-1">
        {items.map((it, i) => (
          <button key={it.key} onClick={() => onPick(it)} className="flex w-full items-center gap-3 rounded-2xl bg-gray-50 p-3 text-left">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: LEVEL_COLOR[it.level] }}>
              {i + 1}
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{it.title}</span>
              <span className="text-xs text-gray-500">{it.sub}</span>
            </span>
            <span className="text-right text-lg font-extrabold">{it.right}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
