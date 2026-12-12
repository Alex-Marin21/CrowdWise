import { useState } from 'react'
import { Utensils, CupSoda, Route, TriangleAlert, ChevronRight, ChevronUp } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'
import { alertText } from './format.js'
import Sheet from './Sheet.jsx'
import TimeSlider from './TimeSlider.jsx'

export default function HomeSheet({ state, minutesAhead, onMinutes, onEat, onStage, onAlerts, initialCollapsed = true }) {
  const { t } = useI18n()
  const [isCollapsed, setIsCollapsed] = useState(initialCollapsed)

  const { dy, handlers } = useSwipe({
    onUp: () => setIsCollapsed(false),
    threshold: 35,
  })

  const alert = state?.alerts?.[0]
  const zoneState = state?.zones?.find((z) => z.id === alert?.zone_id)

  // Collapsed menu
  if (isCollapsed) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] flex justify-center" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>

        <button
          {...handlers}
          onClick={() => setIsCollapsed(false)}
          style={{ ...handlers.style, transform: `translateY(${Math.min(0, dy)}px)` }}
          className="brand-gradient pointer-events-auto flex cursor-grab select-none items-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-white shadow-lg active:cursor-grabbing"
          aria-expanded={false}
        >
          <ChevronUp size={18} />
          {t('home.open_menu')}
        </button>

      </div>
    )
  }

  return (
    <Sheet onClose={() => setIsCollapsed(true)}>

      <p className="text-sm text-gray-500">{t('home.hi')} 👋</p>
      <h2 className="mb-3 text-xl font-extrabold">{t('home.question')}</h2>

      <div className="crowdwise-home-actions mb-3 grid grid-cols-2 gap-3">

        {/* Food and drinks */}
        <div className="brand-gradient rounded-2xl p-3 text-white shadow-md">
          <div className="mb-2 font-bold">{t('home.eat')}</div>

          <button onClick={() => onEat('food')} className="mb-2 flex w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-violet-900 transition-transform active:scale-95">
            <Utensils size={16} />
            {t('chip.food')}
            <ChevronRight size={14} className="ml-auto shrink-0" />
          </button>

          <button onClick={() => onEat('drinks')} className="flex w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-violet-900 transition-transform active:scale-95">
            <CupSoda size={16} />
            {t('home.drinks')}
            <ChevronRight size={14} className="ml-auto shrink-0" />
          </button>
        </div>

        {/* Stage navigation */}
        <button onClick={onStage} className="rounded-2xl bg-violet-50 p-4 text-left shadow-sm transition-transform active:scale-95">

          <Route size={24} strokeWidth={1.8} className="text-brand-purple" />

          <div className="mt-2 font-bold leading-tight text-violet-900">
            {t('home.stage')}
          </div>

          <div className="mt-1 text-[11px] text-violet-700/80">
            {t('home.stage_sub')}
          </div>

        </button>
      </div>

      {/* Time forecast */}
      <TimeSlider value={minutesAhead} onChange={onMinutes} />

      {/* Crowd alert */}
      {alert && (
        <button onClick={onAlerts} className="mt-3 flex w-full items-center gap-2 rounded-2xl border border-red-100 bg-red-50 p-3 text-left text-sm font-semibold text-red-700 transition-colors hover:bg-red-100">
          <TriangleAlert size={20} className="shrink-0 text-red-600" />
          {alertText(t, alert, zoneState)}
        </button>
      )}

    </Sheet>
  )
}