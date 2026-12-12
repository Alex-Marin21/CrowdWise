import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'

// First screen: swipe up anywhere (or tap the arrow) to open the alerts.
export default function IntroScreen({ alertCount, onOpenAlerts }) {
  const { t } = useI18n()
  const { dy, handlers } = useSwipe({ onUp: onOpenAlerts })
  const lift = Math.min(0, dy)

  return (
    <div
      {...handlers}
      className="brand-gradient absolute inset-0 z-[2000] flex select-none flex-col items-center justify-between px-6 py-16 text-white"
      style={{ ...handlers.style, transform: `translateY(${lift}px)`, opacity: 1 + lift / 400 }}
    >
      <div className="text-xs font-semibold tracking-[0.3em] opacity-80">NIBIRU · COSTINEȘTI</div>

      <div className="text-center">
        <div className="mx-auto mb-6 grid h-24 w-24 place-items-center rounded-[28px] bg-white/15 backdrop-blur">
          <div className="grid h-12 w-12 place-items-center rounded-full border-[5px] border-white">
            <div className="h-3 w-3 rounded-full bg-white" />
          </div>
        </div>
        <h1 className="text-4xl font-extrabold">CrowdWise</h1>
        <p className="mt-2 text-white/85">{t('app.tagline')}</p>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/20 px-4 py-2 text-sm font-semibold">
          <span className={`h-2.5 w-2.5 rounded-full ${alertCount ? 'bg-red-400' : 'bg-green-400'}`} />
          {alertCount ? t('intro.alert_count', { count: alertCount }) : t('intro.no_alerts')}
        </div>
      </div>

      <button onClick={onOpenAlerts} className="flex flex-col items-center gap-1 text-sm font-semibold">
        <span className="nudge text-3xl leading-none">︿</span>
        {t('intro.swipe')}
      </button>
    </div>
  )
}
