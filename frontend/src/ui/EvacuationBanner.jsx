import { TriangleAlert, DoorOpen, Footprints, Clock, RotateCcw } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'

export default function EvacuationBanner({ plan, meZone, onEnd }) {
  const { t } = useI18n()

  const assignment = plan?.zones?.find((z) => z.zone_id === meZone)
  const hasRoute = Boolean(assignment?.gate && assignment?.path?.length)

  const gateName = hasRoute ? t(`zones.${assignment.gate}`) : null

  const walkMinutes = hasRoute && Number.isFinite(assignment.walk_minutes)
    ? assignment.walk_minutes
    : null

  const clearMinutes = hasRoute && Number.isFinite(assignment.evacuation_minutes)
    ? assignment.evacuation_minutes
    : null

  return (
    <>
      {/* Emergency simulation banner */}
      <div className="crowdwise-nav-banner absolute inset-x-0 top-0 z-[1100] px-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>

        <div className="crowdwise-nav-card rounded-3xl bg-red-700 p-4 text-white shadow-xl" role="status" aria-live="polite">

          {/* Evacuation instructions */}
          <div className="flex items-center gap-3">

            <span className="crowdwise-nav-icon grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20">
              <TriangleAlert size={27} aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">

              <div className="flex flex-wrap items-center gap-2">

                <h2 className="crowdwise-nav-distance text-xl font-extrabold">
                  {t('evac.demo_title')}
                </h2>

                <span className="rounded-md bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                  DEMO
                </span>

              </div>

              <p className="crowdwise-nav-direction mt-1 text-sm font-medium">
                {!plan
                  ? t('evac.demo_loading')
                  : hasRoute
                    ? t('evac.demo_follow')
                    : t('evac.demo_no_route')}
              </p>

            </div>

          </div>

          {/* Assigned exit and estimated times */}
          {hasRoute && (
            <div className="crowdwise-nav-destination mt-3 space-y-2 border-t border-white/25 pt-3 text-sm">

              <div className="flex items-center gap-2 font-bold">
                <DoorOpen size={18} className="shrink-0" />
                {t('evac.demo_gate', { gate: gateName })}
              </div>

              {walkMinutes != null && (
                <div className="flex items-center gap-2">
                  <Footprints size={15} className="shrink-0" />
                  {t('evac.demo_walk', { minutes: walkMinutes })}
                </div>
              )}

              {clearMinutes != null && (
                <div className="flex items-center gap-2 text-xs text-white/90">
                  <Clock size={15} className="shrink-0" />
                  {t('evac.demo_clear', { minutes: clearMinutes })}
                </div>
              )}

            </div>
          )}

        </div>

      </div>

      {/* End simulation button */}
      <button
        type="button"
        onClick={onEnd}
        className="absolute left-3 z-[1100] flex h-12 items-center justify-center gap-2 rounded-2xl bg-white px-3 text-center text-sm font-bold leading-tight text-gray-700 shadow-md transition-transform hover:bg-gray-50 active:scale-95"
        style={{
          bottom: 'max(16px, env(safe-area-inset-bottom))',
          width: 'min(220px, calc((100% - 36px) / 2))',
        }}
      >

        <RotateCcw size={18} className="shrink-0" />
        <span>{t('evac.demo_end')}</span>

      </button>

    </>
  )
}