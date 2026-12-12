import { ChevronUp, Bell } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'

export default function IntroScreen({ alertCount, onOpenAlerts, onOpenMap }) {
  const { t } = useI18n()
  const { dy, handlers } = useSwipe({ onUp: onOpenMap })
  const lift = Math.min(0, dy)

  return (
    <div
      {...handlers}
      className="crowdwise-intro brand-gradient absolute inset-0 z-[2000] flex select-none flex-col items-center justify-between px-6 py-16 text-white"
      style={{ ...handlers.style, transform: `translateY(${lift}px)`, opacity: Math.max(0, 1 + lift / 400) }}
    >

      <div className="text-xs font-semibold tracking-[0.3em] opacity-80">
        NIBIRU · COSTINEȘTI
      </div>

      {/* Logo and welcome message */}
      <div className="crowdwise-intro-main text-center">

        <div className="crowdwise-intro-logo mx-auto mb-6 grid h-24 w-24 place-items-center rounded-[28px] bg-white/15 backdrop-blur">

          <div className="grid h-12 w-12 place-items-center rounded-full border-[5px] border-white">
            <div className="h-3 w-3 rounded-full bg-white" />
          </div>

        </div>

        <div className="crowdwise-intro-copy">

          <h1 className="text-4xl font-extrabold">
            CrowdWise
          </h1>

          <p className="mt-2 text-white/85">
            {t('app.tagline')}
          </p>

          <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onOpenAlerts} className="crowdwise-intro-alert mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/20 px-4 py-2 text-sm font-semibold transition hover:bg-white/30 active:scale-95">

            <Bell size={16} />

            <span className={`h-2.5 w-2.5 rounded-full ${alertCount ? 'animate-pulse bg-red-400' : 'bg-green-400'}`} />

            {alertCount ? t('intro.alert_count', { count: alertCount }) : t('intro.no_alerts')}

          </button>

        </div>

      </div>

      {/* Open map */}
      <button type="button" onPointerDown={(e) => {
        e.stopPropagation()
        handlers.onPointerDown(e)
      }} onClick={onOpenMap} className="crowdwise-intro-swipe flex cursor-pointer flex-col items-center gap-1 text-sm font-semibold transition hover:opacity-80">

        <ChevronUp size={32} className="nudge" />
        {t('intro.swipe')}

      </button>

    </div>
  )
}