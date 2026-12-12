import { useState } from 'react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { Search, X, Bell, Globe, Utensils, Wine, Coffee, Mic, History, MapPin, ChevronRight, LayoutGrid } from 'lucide-react'

const CHIPS = [
  { id: 'all', icon: LayoutGrid },
  { id: 'food', icon: Utensils },
  { id: 'nightlife', icon: Wine },
  { id: 'coffee', icon: Coffee },
  { id: 'stages', icon: Mic },
]

// Search box + category chips + alerts bell + RO/EN toggle.
export default function TopBar({ zones, stands, category, onCategory, onPickStand, onPickZone, alertCount, onBell, offline, minutesAhead }) {
  const { t, lang, setLang } = useI18n()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const results = q
    ? [
        ...zones
          .filter((z) => z.type !== 'outside' && t(`zones.${z.id}`).toLowerCase().includes(q))
          .map((z) => ({ kind: 'zone', id: z.id, label: t(`zones.${z.id}`), sub: '📍' })),
        ...stands
          .filter((s) => s.name.toLowerCase().includes(q))
          .map((s) => ({ kind: 'stand', id: s.id, label: s.name, sub: t(`zones.${s.zone_id}`) })),
      ].slice(0, 7)
    : []

  const pick = (r) => {
    setQuery('')
    if (r.kind === 'zone') onPickZone(r.id)
    else onPickStand(r.id)
  }

  return (
    <div className="absolute inset-x-0 top-0 z-[1000] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="w-full rounded-full bg-white py-3 pr-10 pl-10 text-[15px] shadow-lg outline-none"
          />
          <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-gray-400" />
          {query && (
            <button onClick={() => setQuery('')} className="absolute top-1/2 right-3 -translate-y-1/2 text-gray-400">
              <X size={18} />
            </button>
          )}
          {q && (
            <div className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl bg-white shadow-xl">
              {results.length === 0 && <div className="p-4 text-sm text-gray-500">{t('search.no_results')}</div>}
              {results.map((r) => (
                <button key={r.kind + r.id} onClick={() => pick(r)} className="flex w-full justify-between border-b border-gray-100 px-4 py-3 text-left last:border-0">
                  <span className="font-semibold">{r.label}</span>
                  <span className="text-sm text-gray-400">{r.sub}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button onClick={onBell} className="relative grid h-11 w-11 place-items-center rounded-full bg-white text-lg shadow-lg" aria-label="alerts">
          <Bell size={20} className="text-brand-purple" />
          {alertCount > 0 && (
            <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
              {alertCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setLang(lang === 'ro' ? 'en' : 'ro')}
          className="brand-gradient flex h-11 w-11 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-bold text-white shadow-lg transition-transform active:scale-95"
        >
          <Globe size={15} />
          {lang === 'ro' ? 'EN' : 'RO'}
        </button>
      </div>

      {!q && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              onClick={() => onCategory(c.id)}
              aria-pressed={category === c.id}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold shadow transition-colors ${category === c.id ? 'bg-gray-900 text-white' : 'bg-white text-gray-800'}`}
            >
              <c.icon size={14} strokeWidth={2} />
              {t(`chip.${c.id}`)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {offline && <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-semibold text-white">{t('status.offline')}</span>}
        {minutesAhead > 0 && (
          <span className="brand-gradient rounded-full px-3 py-1 text-xs font-semibold text-white">{t('time.estimate', { minutes: minutesAhead })}</span>
        )}
      </div>
    </div>
  )
}
