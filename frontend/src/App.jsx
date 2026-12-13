import { useEffect, useMemo, useState } from 'react'
import { getBalance, getDemo, setDemo, getStands, getZones } from './api.js'
import { useCrowdState } from './hooks/useCrowdState.js'
import { useRoute } from './hooks/useRoute.js'
import { useEvacuation } from './hooks/useEvacuation.js'
import { useWhatIf } from './hooks/useWhatIf.js'
import { useWalkTimes } from './hooks/useWalkTimes.js'
import { useI18n } from './i18n/I18nContext.jsx'
import MapView from './map/MapView.jsx'
import BalanceSheet from './ui/BalanceSheet.jsx'
import AlertsSheet from './ui/AlertsSheet.jsx'
import DemoPanel from './ui/DemoPanel.jsx'
import EvacuationBanner from './ui/EvacuationBanner.jsx'
import HomeSheet from './ui/HomeSheet.jsx'
import IntroScreen from './ui/IntroScreen.jsx'
import { NavBanner, NavSheet } from './ui/Navigation.jsx'
import OrganizerSheet from './ui/OrganizerSheet.jsx'
import PickSheet from './ui/PickSheet.jsx'
import StandSheet from './ui/StandSheet.jsx'
import TopBar from './ui/TopBar.jsx'
import WhatIfSheet from './ui/WhatIfSheet.jsx'
import ZoneSheet from './ui/ZoneSheet.jsx'

// No GPS in the demo: "You" are always in this zone.
const ME_ZONE = 'comedy_club'

// Parts of the map to show in the organizer tools: [[x, y], [x, y]]
const STANDS_AREA = [[1060, 365], [1690, 665]]
const FESTIVAL_AREA = [[860, 290], [1740, 850]]
const GATES_AREA = [[660, 200], [1870, 920]]

// Simulated incident location for the demo.
const DEMO_INCIDENT_ZONE = 'nibiru_arena'

export default function App() {
  const { t } = useI18n()

  const [zones, setZones] = useState([])
  const [stands, setStands] = useState([])
  const [minutesAhead, setMinutesAhead] = useState(0)
  const [category, setCategory] = useState('all')
  const [showIntro, setShowIntro] = useState(true)
  const [alertsOpen, setAlertsOpen] = useState(false)

  // panel: home | stand | zone | pick-food | pick-stage | nav | evacuation | organizer | balance | whatif | demo
  const [panel, setPanel] = useState({ type: 'home' })

  const [demoChanges, setDemoChanges] = useState(0)
  const { state, offline } = useCrowdState(minutesAhead, demoChanges)
  const { state: nowState } = useCrowdState(0, demoChanges)

  // Evacuation mode always uses the current crowd state.
  const evacuating = panel.type === 'evacuation'
  const evacuation = useEvacuation(evacuating, DEMO_INCIDENT_ZONE, 0)

  useEffect(() => {
    getZones().then(setZones).catch(() => {})
    getStands().then(setStands).catch(() => {})
  }, [])

  const standById = useMemo(() => Object.fromEntries(stands.map((s) => [s.id, s])), [stands])
  const queueById = useMemo(() => Object.fromEntries((state?.queues ?? []).map((q) => [q.stand_id, q])), [state])
  const zoneStateById = useMemo(() => Object.fromEntries((state?.zones ?? []).map((z) => [z.id, z])), [state])

  // Candidates for faster nearby food and drinks
  const selected = panel.type === 'stand' ? standById[panel.id] : null
  const pickCategory = panel.type === 'pick-food' ? panel.category : selected?.category

  const candidates = (state?.queues ?? [])
    .filter((q) => {
      const matchesCategory = pickCategory === 'drinks'
        ? ['nightlife', 'coffee'].includes(q.category)
        : q.category === pickCategory

      return matchesCategory && standById[q.stand_id] && q.stand_id !== selected?.id
    })
    .sort((a, b) => a.wait_minutes - b.wait_minutes)
    .slice(0, 12)

  const stageZones = zones.filter((z) => z.type === 'stage')

  const walkZoneIds =
    panel.type === 'stand'
      ? [selected?.zone_id, ...candidates.map((q) => q.zone_id)].filter(Boolean)
      : panel.type === 'pick-food'
        ? candidates.map((q) => q.zone_id)
        : panel.type === 'pick-stage'
          ? stageZones.map((z) => z.id)
          : []

  const walks = useWalkTimes(ME_ZONE, walkZoneIds, minutesAhead)

  const withTotal = (q) => {
    const walk = walks[q.zone_id]

    return { stand: standById[q.stand_id], queue: q, walk, total: walk != null ? walk + q.wait_minutes : null }
  }

  const ranked = candidates.map(withTotal).filter((c) => c.total != null).sort((a, b) => a.total - b.total)

  let selectedItem = null
  let alternatives = []

  if (selected) {
    const q = queueById[selected.id]
    const walk = walks[selected.zone_id]

    selectedItem = { stand: selected, queue: q, walk, total: walk != null ? walk + (q?.wait_minutes ?? 0) : null }

    if (selectedItem.total != null) {
      alternatives = ranked
        .map((c) => ({ ...c, save: selectedItem.total - c.total }))
        .filter((c) => c.save >= 3)
        .slice(0, 2)
    }
  }

  // Same moment, three versions of the queues: now | same_tip | crowdwise
  const balance = panel.type === 'balance' ? panel.data[panel.mode] : null

  // What if the organizer moves a show or closes a gate
  const whatIf = useWhatIf(panel.type === 'whatif', t)

  // Organizer tools: the map belongs to the tool, no search bar and no taps
  const toolOpen = !!balance || panel.type === 'whatif'

  // Navigation
  const navigating = panel.type === 'nav'
  const navStand = navigating && panel.standId ? standById[panel.standId] : null

  // Route preview before starting navigation
  const previewTo = panel.type === 'stand' ? selected?.zone_id : panel.type === 'zone' ? panel.id : null
  const route = useRoute(ME_ZONE, navigating ? panel.to : previewTo, minutesAhead)

  const openStand = (id) => {
    const s = standById[id]
    if (!s) return

    setAlertsOpen(false)
    setPanel({ type: 'stand', id })
  }

  const goToStand = (id, saved) => setPanel({
    type: 'nav', to: standById[id].zone_id, standId: id, saved
  })

  const openZone = (id) => {
    setAlertsOpen(false)
    setPanel({ type: 'zone', id })
  }

  const home = () => setPanel({ type: 'home' })

  // Compare the queues with and without CrowdWise (one moment: the numbers stay still while you switch)
  const startBalance = () => {
    getBalance()
      .then((data) => {
        setAlertsOpen(false)
        setMinutesAhead(0)
        setCategory('all')
        setPanel({ type: 'balance', mode: 'now', data })
      })
      .catch(() => {})
  }

  // Hidden panel for the presenter: Shift+D, or hold the Organizer button
  const openDemoPanel = () => {
    setShowIntro(false)
    setAlertsOpen(false)
    setPanel({ type: 'demo' })
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.shiftKey && e.code === 'KeyD' && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.tagName !== 'INPUT') openDemoPanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Other time or rain: back to the plain map, with fresh data
  const changeDemo = (next) => {
    setDemo(next)
    setDemoChanges((n) => n + 1)
    setMinutesAhead(0)
    setPanel({ type: 'home', collapsed: true })
  }

  // Simulate an evacuation triggered by the organizers.
  const startEvacuationDemo = () => {
    setShowIntro(false)
    setAlertsOpen(false)
    setMinutesAhead(0)
    setPanel({ type: 'evacuation' })
  }

  // Return to the normal map after the simulation.
  const endEvacuationDemo = () => {
    setPanel({ type: 'home', collapsed: true })
  }

  return (
    <div className="crowdwise-app relative mx-auto h-full max-w-[480px] overflow-hidden bg-[#f4efe4]">

      {/* Map area */}
      <div className="crowdwise-map-area absolute inset-0">

        {zones.length > 0 && (
          <MapView
            zones={zones} stands={stands}
            state={evacuating ? nowState : balance && state ? { ...state, queues: balance.queues } : whatIf.zones ? { zones: whatIf.zones } : state}
            frame={balance ? STANDS_AREA : whatIf.result ? (whatIf.result.closed_gate ? GATES_AREA : FESTIVAL_AREA) : null}
            zoneNotes={whatIf.notes}
            flows={balance?.tips}
            flowColor={panel.mode === 'same_tip' ? '#ef4444' : '#7b2cf5'}
            category={evacuating ? 'all' : panel.type === 'whatif' ? 'none' : navigating ? (navStand?.category ?? 'stages') : category}
            meZone={ME_ZONE}
            selectedStandId={panel.type === 'stand' ? panel.id : panel.standId}
            route={!evacuating && (navigating || previewTo) ? route : null}
            preview={!navigating && !evacuating}
            evacuation={evacuating ? evacuation : null}
            onZoneClick={(id) => !evacuating && !navigating && !toolOpen && openZone(id)}
            onStandClick={(id) => !evacuating && !navigating && !toolOpen && openStand(id)}
            t={t}
          />
        )}

        {/* Evacuation, navigation or normal search bar */}
        {evacuating ? (

          <EvacuationBanner plan={evacuation} meZone={ME_ZONE} onEnd={endEvacuationDemo} />

        ) : navigating ? (

          <NavBanner
            route={route}
            targetName={navStand?.name ?? t(`zones.${panel.to}`)}
            queueNote={navStand && queueById[navStand.id] ? `${navStand.name}: ${queueById[navStand.id].wait_minutes} min ${t('stand.queue')}` : null}
          />

        ) : !toolOpen && (

          <TopBar
            zones={zones} stands={stands}
            category={category} onCategory={setCategory}
            onPickStand={openStand} onPickZone={openZone}
            alertCount={nowState?.alerts?.length ?? 0}
            onBell={() => setAlertsOpen(true)}
            offline={offline} minutesAhead={minutesAhead}
            onHoldOrganizer={openDemoPanel}
            onOrganizer={() => {
              setAlertsOpen(false)
              setPanel({ type: 'organizer' })
            }}
          />

        )}

      </div>

      {/* Main menu */}
      {panel.type === 'home' && (
        <HomeSheet
          initialCollapsed={panel.collapsed ?? true}
          state={state} minutesAhead={minutesAhead}
          onMinutes={setMinutesAhead}
          onEat={(kind) => setPanel({ type: 'pick-food', category: kind })}
          onStage={() => {
            setCategory('stages')
            setPanel({ type: 'pick-stage' })
          }}
          onAlerts={() => setAlertsOpen(true)}
        />
      )}

      {/* Hidden panel for the presenter */}
      {panel.type === 'demo' && (
        <DemoPanel
          time={nowState?.time} raining={nowState?.raining}
          demo={getDemo()} onChange={changeDemo}
          onIncident={startEvacuationDemo}
          onClose={() => setPanel({ type: 'home', collapsed: true })}
        />
      )}

      {/* Organizer tools */}
      {panel.type === 'organizer' && (
        <OrganizerSheet
          onWhatIf={() => {
            setMinutesAhead(0)
            setPanel({ type: 'whatif' })
          }}
          onBalance={startBalance}
          onIncident={startEvacuationDemo}
          onClose={() => setPanel({ type: 'home', collapsed: true })}
        />
      )}

      {panel.type === 'whatif' && (
        <WhatIfSheet whatIf={whatIf} onClose={() => setPanel({ type: 'organizer' })} />
      )}

      {/* With / without CrowdWise */}
      {balance && (
        <BalanceSheet
          data={panel.data} mode={panel.mode}
          onMode={(mode) => setPanel({ ...panel, mode })}
          onClose={() => setPanel({ type: 'organizer' })}
        />
      )}

      {/* Stand details */}
      {panel.type === 'stand' && (
        <StandSheet
          key={panel.id}
          item={selectedItem} alternatives={alternatives}
          onGo={goToStand}
          onClose={() => setPanel({ type: 'home', collapsed: true })}
        />
      )}

      {/* Zone details */}
      {panel.type === 'zone' && (
        <ZoneSheet
          key={panel.id}
          zoneState={zoneStateById[panel.id]}
          isPrediction={state?.is_prediction}
          onGo={() => setPanel({ type: 'nav', to: panel.id })}
          onClose={() => setPanel({ type: 'home', collapsed: true })}
        />
      )}

      {/* Food and drink recommendations */}
      {panel.type === 'pick-food' && (
        <PickSheet
          title={t(panel.category === 'drinks' ? 'pick.drinks_title' : 'pick.food_title')}
          loading={candidates.length > 0 && ranked.length === 0}
          items={ranked.slice(0, 6).map((c) => ({
            key: c.stand.id,
            standId: c.stand.id,
            level: c.queue.queue_level,
            title: c.stand.name,
            sub: `${t(`zones.${c.stand.zone_id}`)} · ${c.queue.wait_minutes} min ${t('stand.queue')} + ${c.walk} min ${t('stand.walk')}`,
            right: `${c.total} min`,
          }))}
          onPick={(it) => goToStand(it.standId, 0)}
          onClose={home}
        />
      )}

      {/* Stage recommendations */}
      {panel.type === 'pick-stage' && (
        <PickSheet
          title={t('pick.stage_title')}
          items={stageZones
            .map((z) => zoneStateById[z.id])
            .filter(Boolean)
            .sort((a, b) => a.density - b.density)
            .map((z) => ({
              key: z.id,
              zoneId: z.id,
              level: z.level,
              title: t(`zones.${z.id}`),
              sub: `${t(`level.${z.level}`)} · ${Math.round(z.density * 100)}% · ${t(`trend.${z.trend}`)}`,
              right: walks[z.id] != null ? `${walks[z.id]} min` : '…',
            }))}
          onPick={(it) => setPanel({ type: 'nav', to: it.zoneId })}
          onClose={home}
        />
      )}

      {/* Navigation panel */}
      {navigating && (
        <NavSheet
          route={route} stand={navStand}
          queue={navStand ? queueById[navStand.id] : null}
          saved={panel.saved} onStop={home}
        />
      )}

      {/* Alerts panel */}
      {!evacuating && alertsOpen && (
        <AlertsSheet
          state={nowState} standById={standById}
          onClose={() => setAlertsOpen(false)}
          onAlertClick={openZone} onStandClick={openStand}
        />
      )}

      {/* Intro screen */}
      {showIntro && (
        <IntroScreen
          alertCount={nowState?.alerts?.length ?? 0}
          onOpenAlerts={() => {
            setShowIntro(false)
            setAlertsOpen(true)
          }}
          onOpenMap={() => {
            setShowIntro(false)
            setAlertsOpen(false)
            setPanel({ type: 'home' })
          }}
        />
      )}

    </div>
  )
}