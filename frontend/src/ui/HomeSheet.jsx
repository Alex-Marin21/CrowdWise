import { useI18n } from '../i18n/I18nContext.jsx'
import { alertText } from './format.js'
import Sheet from './Sheet.jsx'
import TimeSlider from './TimeSlider.jsx'

// v2-1 "Acasă": two big actions, time slider, top alert.
export default function HomeSheet({ state, standById, minutesAhead, onMinutes, onEat, onStage, onAlerts }) {
  const { t } = useI18n()
  const best = (state?.queues ?? [])
    .filter((q) => q.category === 'food' && standById[q.stand_id])
    .sort((a, b) => a.wait_minutes - b.wait_minutes)[0]
  const alert = state?.alerts?.[0]
  const zoneState = state?.zones?.find((z) => z.id === alert?.zone_id)

  return (
    <Sheet>
      <p className="text-sm text-gray-500">{t('home.hi')} 👋</p>
      <h2 className="mb-3 text-xl font-extrabold">{t('home.question')}</h2>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <button onClick={onEat} className="brand-gradient rounded-2xl p-3 text-left text-white shadow-lg">
          <div className="text-xl">🍴</div>
          <div className="mt-1 font-bold leading-tight">{t('home.eat')}</div>
          {best && <div className="mt-1 text-[11px] opacity-85">{t('home.eat_sub', { name: standById[best.stand_id].name, minutes: best.wait_minutes })}</div>}
        </button>
        <button onClick={onStage} className="rounded-2xl bg-violet-50 p-3 text-left">
          <div className="text-xl">🎤</div>
          <div className="mt-1 font-bold leading-tight text-violet-900">{t('home.stage')}</div>
          <div className="mt-1 text-[11px] text-violet-700/80">{t('home.stage_sub')}</div>
        </button>
      </div>
      <TimeSlider value={minutesAhead} onChange={onMinutes} />
      {alert && (
        <button onClick={onAlerts} className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-red-50 p-3 text-left text-sm font-semibold text-red-700">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-red-500 text-xs text-white">!</span>
          {alertText(t, alert, zoneState)}
        </button>
      )}
    </Sheet>
  )
}
