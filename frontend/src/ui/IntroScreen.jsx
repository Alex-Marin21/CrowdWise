import { ChevronUp } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSwipe } from '../hooks/useSwipe.js'

const ROUTE_PATH = 'M3 74 L19 67 L32 73 L45 58 L58 60 L69 53 L76 43 L81 34 L92 21'

export default function IntroScreen({ alertCount, onOpenAlerts, onOpenMap }) {
  const { t } = useI18n()
  const { dy, handlers } = useSwipe({ onUp: onOpenMap })
  const lift = Math.min(0, dy)

  return (
    <div
      {...handlers}
      className="crowdwise-intro absolute inset-0 z-[2000] grid select-none grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] justify-items-center px-6 text-white"
      style={{
        ...handlers.style,
        transform: `translateY(${lift}px)`,
        opacity: Math.max(0, 1 + lift / 400),
      }}
    >
      {/* Festival name */}
      <div className="self-start font-mono text-base font-semibold tracking-[0.3em]">
        NIBIRU
      </div>

      <div className="crowdwise-intro-main text-center">

        {/* Animated CrowdWise logo */}
        <svg aria-hidden="true" viewBox="0 0 124 90" className="crowdwise-intro-logo mx-auto" style={{ transform: 'scale(1.15)' }}>

          <defs>
            <linearGradient id="intro-planet" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop stopColor="#ff589d" />
              <stop offset=".52" stopColor="#ff2d87" />
              <stop offset="1" stopColor="#8246f4" />
            </linearGradient>

            <clipPath id="intro-planet-disc">
              <circle cx="92" cy="21" r="18" />
            </clipPath>
          </defs>

          {/* White route */}
          <path
            d="m3 74 16-7 13 6 13-15 13 2 11-7 7-10 5-9"
            fill="none"
            stroke="white"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Route waypoint */}
          <circle cx="58" cy="60" r="8" fill="none" stroke="white" strokeWidth="1.6" />
          <circle cx="58" cy="60" r="4.3" fill="white" />

          {/* First travelling point */}
          <circle r="3.3" fill="#3094ff" opacity="0" className="motion-reduce:hidden">

            <animateMotion
              path={ROUTE_PATH}
              begin="0s"
              dur="2.5s"
              repeatCount="indefinite"
              calcMode="paced"
            />

            <animate
              attributeName="fill"
              values="#3094ff;#ed49bb;#7b52ff;#3094ff"
              keyTimes="0;0.333333;0.666667;1"
              calcMode="discrete"
              dur="7.5s"
              repeatCount="indefinite"
            />

            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.05;0.85;1"
              dur="2.5s"
              repeatCount="indefinite"
            />

          </circle>

          {/* Second travelling point */}
          <circle r="3.3" fill="#7b52ff" opacity="0" className="motion-reduce:hidden">

            <animateMotion
              path={ROUTE_PATH}
              begin="1.25s"
              dur="2.5s"
              repeatCount="indefinite"
              calcMode="paced"
            />

            <animate
              attributeName="fill"
              values="#7b52ff;#3094ff;#ed49bb;#7b52ff"
              keyTimes="0;0.333333;0.666667;1"
              calcMode="discrete"
              begin="1.25s"
              dur="7.5s"
              repeatCount="indefinite"
            />

            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.05;0.85;1"
              begin="1.25s"
              dur="2.5s"
              repeatCount="indefinite"
            />

          </circle>

          {/* Static points for reduced motion */}
          <circle cx="68" cy="54" r="3.3" fill="#3094ff" className="hidden motion-reduce:block" />
          <circle cx="75" cy="44" r="3.2" fill="#7b52ff" className="hidden motion-reduce:block" />

          {/* Planet */}
          <circle cx="92" cy="21" r="18" fill="url(#intro-planet)" />

          {/* Planet surface details */}
          <g clipPath="url(#intro-planet-disc)" fill="none" stroke="#ffc2e4" strokeLinecap="round">

            <path
              d="M75 11c8 2 14 2 26-2M73 21c7-3 15 1 24-2m-15 10c6 2 17 2 28-2m-37 9c8-1 16 0 25-2"
              strokeWidth="4"
              opacity=".47"
            />

            <path d="M74 25c7 3 12 3 19 2m4-13 12-3" strokeWidth="2" opacity=".38" />

          </g>

        </svg>

        {/* Application name */}
        <div className="crowdwise-intro-copy">

          <h1 className="crowdwise-intro-title font-extrabold tracking-[-0.05em]">
            Crowd<span className="text-brand-pink">Wise</span>
          </h1>

          {/* Alerts button */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onOpenAlerts}
            className="crowdwise-intro-alert inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.08] px-3.5 py-2 text-xs font-semibold transition hover:bg-white/15 active:scale-95"
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${alertCount ? 'animate-pulse bg-brand-pink' : 'bg-green-400'}`}
            />

            {alertCount ? t('intro.alert_count', { count: alertCount }) : t('intro.no_alerts')}
          </button>

        </div>
      </div>

      {/* Open map */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation()
          handlers.onPointerDown(e)
        }}
        onClick={onOpenMap}
        className="crowdwise-intro-swipe flex cursor-pointer flex-col items-center gap-1 self-end text-xs font-semibold transition hover:opacity-80"
      >
        <ChevronUp aria-hidden="true" size={18} className="nudge" />
        {t('intro.swipe')}
      </button>

    </div>
  )
}