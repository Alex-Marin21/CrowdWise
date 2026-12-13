import { useState, useEffect, useRef } from 'react'
import { useHold } from '../hooks/useHold.js'
import { useI18n } from '../i18n/I18nContext.jsx'
import { Search, X, Bell, Globe, Utensils, Wine, Coffee, Mic, History, MapPin, ChevronRight, LayoutGrid, ClipboardList } from 'lucide-react'

const CHIPS = [
  { id: 'all', icon: LayoutGrid },
  { id: 'food', icon: Utensils },
  { id: 'nightlife', icon: Wine },
  { id: 'coffee', icon: Coffee },
  { id: 'stages', icon: Mic },
]

const HISTORY_KEY = 'crowdwise_recent_searches'
const MAX_HISTORY = 5

// Load saved destinations
function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')

    if (!Array.isArray(saved)) return []

    return saved
      .filter((r) => r && ['zone', 'stand'].includes(r.kind) && typeof r.id === 'string')
      .slice(0, MAX_HISTORY)
  } catch {
    return []
  }
}

export default function TopBar({ zones, stands, category, onCategory, onPickStand, onPickZone, alertCount, onBell, offline, minutesAhead, onOrganizer, onHoldOrganizer }) {
  const { t, lang, setLang } = useI18n()

  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [history, setHistory] = useState(loadHistory)

  const hold = useHold(onHoldOrganizer, onOrganizer)

  const searchRef = useRef(null)
  const inputRef = useRef(null)

  const q = query.trim().toLowerCase()

  // Save recent destinations
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
    } catch {
      // Storage is unavailable.
    }
  }, [history])

  // Close the dropdown when tapping outside
  useEffect(() => {
    const handleOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false)
        setQuery('')
        inputRef.current?.blur()
      }
    }

    document.addEventListener('pointerdown', handleOutside, true)

    return () => {
      document.removeEventListener('pointerdown', handleOutside, true)
    }
  }, [])

  // Available destinations
  const destinations = [
    ...zones
      .filter((z) => z.type !== 'outside')
      .map((z) => ({
        kind: 'zone',
        id: z.id,
        label: t(`zones.${z.id}`),
        sub: '',
      })),

    ...stands.map((s) => ({
      kind: 'stand',
      id: s.id,
      label: s.name,
      sub: t(`zones.${s.zone_id}`),
    })),
  ]

  // Search results
  const results = q
    ? destinations
        .filter((r) => r.label.toLowerCase().includes(q))
        .slice(0, 7)
    : []

  // Resolve recent destinations using the current language
  const recentResults = history
    .map((r) => destinations.find((d) => d.kind === r.kind && d.id === r.id))
    .filter(Boolean)

  // Select a destination and save it to history
  const pick = (r) => {
    setHistory((previous) => [
      { kind: r.kind, id: r.id },
      ...previous.filter((item) => item.kind !== r.kind || item.id !== r.id),
    ].slice(0, MAX_HISTORY))

    setQuery('')
    setSearchOpen(false)
    inputRef.current?.blur()

    if (r.kind === 'zone') {
      onPickZone(r.id)
    } else {
      onPickStand(r.id)
    }
  }

  // Remove one destination
  const removeRecent = (r) => {
    setHistory((previous) =>
      previous.filter((item) => item.kind !== r.kind || item.id !== r.id)
    )
  }

  // Clear the entire history
  const clearHistory = () => {
    setHistory([])
  }

  return (
    <div className="crowdwise-topbar absolute inset-x-0 top-0 z-[1000] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>

      {/* Search bar and top buttons */}
      <div className="flex items-center gap-2">

        <div ref={searchRef} className="relative min-w-0 flex-1">

          <input
            ref={inputRef}
            value={query}
            onFocus={() => setSearchOpen(true)}
            onClick={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setSearchOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                setSearchOpen(false)
                inputRef.current?.blur()
              }
            }}
            placeholder={t('search.placeholder')}
            className="crowdwise-search-input w-full rounded-full bg-white py-3 pr-10 pl-10 text-[15px] shadow-lg outline-none"
          />

          <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-gray-400" />

          {query && (
            <button onClick={() => {
              setQuery('')
              inputRef.current?.focus()
              setSearchOpen(true)
            }} aria-label={t('search.clear')} className="absolute top-1/2 right-3 -translate-y-1/2 text-gray-400">

              <X size={18} />

            </button>
          )}

          {/* Search dropdown */}
          {searchOpen && (
            <div className="crowdwise-search-dropdown absolute inset-x-0 top-full z-10 mt-2 max-h-[55vh] overflow-y-auto rounded-2xl bg-white shadow-xl">

              {q ? (
                <>
                  {/* Search results */}
                  {results.length === 0 && (
                    <div className="p-4 text-sm text-gray-500">
                      {t('search.no_results')}
                    </div>
                  )}

                  {results.map((r) => (
                    <button key={`${r.kind}-${r.id}`} onClick={() => pick(r)} className="flex w-full items-center gap-3 border-b border-gray-100 px-3 py-3 text-left transition-colors last:border-0 hover:bg-violet-50">

                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-brand-purple">
                        <MapPin size={18} />
                      </span>

                      <span className="min-w-0 flex-1">

                        <span className="block text-sm font-semibold text-gray-900">
                          {r.label}
                        </span>

                        {r.sub && (
                          <span className="block text-xs text-gray-500">
                            {r.sub}
                          </span>
                        )}

                      </span>

                      <ChevronRight size={16} className="shrink-0 text-gray-400" />

                    </button>
                  ))}
                </>
              ) : (
                <>
                  {/* Recent searches header */}
                  <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-3">

                    <div className="flex items-center gap-1.5 text-sm font-bold text-gray-800">
                      <History size={16} className="shrink-0 text-brand-purple" />
                      {t('search.recent')}
                    </div>

                    {history.length > 0 && (
                      <button onClick={clearHistory} className="shrink-0 text-xs font-semibold text-brand-purple transition-colors hover:text-pink-600">
                        {t('search.clear_history')}
                      </button>
                    )}

                  </div>

                  {/* Empty history */}
                  {recentResults.length === 0 && (
                    <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">

                      <div className="grid h-12 w-12 place-items-center rounded-full bg-violet-50">
                        <History size={23} className="text-brand-purple" />
                      </div>

                      <p className="text-sm text-gray-500">
                        {t('search.recent_empty')}
                      </p>

                    </div>
                  )}

                  {/* Recent destinations */}
                  {recentResults.map((r) => (
                    <div key={`${r.kind}-${r.id}`} className="flex items-center gap-2 border-b border-gray-100 px-3 py-2 transition-colors last:border-0 hover:bg-gray-50">

                      <button onClick={() => pick(r)} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left">

                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-brand-purple">
                          <History size={18} />
                        </span>

                        <span className="min-w-0 flex-1">

                          <span className="block text-sm font-semibold text-gray-900">
                            {r.label}
                          </span>

                          {r.sub && (
                            <span className="block text-xs text-gray-500">
                              {r.sub}
                            </span>
                          )}

                        </span>

                      </button>

                      <button onClick={() => removeRecent(r)} aria-label={t('search.remove_recent', { name: r.label })} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500">
                        <X size={16} />
                      </button>

                    </div>
                  ))}

                </>
              )}

            </div>
          )}

        </div>

        {/* Alerts button */}
        <button onClick={onBell} className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-lg shadow-lg" aria-label="alerts">

          <Bell size={20} className="text-brand-purple" />

          {alertCount > 0 && (
            <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
              {alertCount}
            </span>
          )}

        </button>

        {/* Language switch */}
        <button onClick={() => setLang(lang === 'ro' ? 'en' : 'ro')} className="brand-gradient flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-bold text-white shadow-lg transition-transform active:scale-95">

          <Globe size={15} />
          {lang === 'ro' ? 'EN' : 'RO'}

        </button>

      </div>

      {/* Category chips with hidden scrollbar */}
      {!searchOpen && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">

          {CHIPS.map((c) => (
            <button key={c.id} onClick={() => onCategory(c.id)} aria-pressed={category === c.id} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold shadow transition-colors ${category === c.id ? 'bg-gray-900 text-white' : 'bg-white text-gray-800'}`}>

              <c.icon size={14} strokeWidth={2} />
              {t(`chip.${c.id}`)}

            </button>
          ))}

        </div>
      )}

      {/* Status indicators */}
      <div className="mt-2 flex flex-wrap items-center gap-2">

        {offline && (
          <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-semibold text-white">
            {t('status.offline')}
          </span>
        )}

        {minutesAhead > 0 && (
          <span className="brand-gradient rounded-full px-3 py-1 text-xs font-semibold text-white">
            {t('time.estimate', { minutes: minutesAhead })}
          </span>
        )}

        {/* Organizer tools — demo only */}
        {!searchOpen && (
          <button type="button" {...hold} className="ml-auto flex touch-manipulation select-none [-webkit-touch-callout:none] items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-sm transition active:scale-95">

            <ClipboardList size={16} className="shrink-0 text-brand-purple" />

            {t('organizer.open')}

            <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-purple">
              DEMO
            </span>

          </button>
        )}

      </div>

    </div>
  )
}