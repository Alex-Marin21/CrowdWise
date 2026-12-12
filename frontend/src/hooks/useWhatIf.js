import { useEffect, useState } from 'react'
import { getWhatIf, getWhatIfShows } from '../api.js'

const GATES = ['entrance_nw', 'entrance_se']
const NOTE_FROM = 0.08 // smaller differences are not worth a label

// "What if" tool of the organizer. `active` false → forgets everything.
export function useWhatIf(active, t) {
  const [options, setOptions] = useState(null) // { time, shows }
  const [change, setChange] = useState(null) // { show, shift } | { close_gate }
  const [result, setResult] = useState(null)
  const [index, setIndex] = useState(0) // moment on the time slider
  const [view, setView] = useState('change') // plan | change
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!active) return
    let alive = true
    getWhatIfShows()
      .then((o) => {
        if (!alive) return
        setOptions(o)
        const show = [...o.shows].sort((a, b) => b.shifts.length - a.shifts.length)[0]
        setChange(show ? { show: show.id, shift: show.shifts.includes(20) ? 20 : show.shifts[0] } : { close_gate: GATES[0] })
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      setOptions(null)
      setChange(null)
      setResult(null)
      setFailed(false)
    }
  }, [active])

  useEffect(() => {
    if (!change || !options) return
    let alive = true
    getWhatIf({ ...change, at: options.time })
      .then((r) => {
        if (!alive) return
        setResult(r)
        setIndex(r.worst)
        setView('change')
        setFailed(false)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [change, options])

  const moment = result?.moments[index]
  const planned = moment && Object.fromEntries(moment.plan.map((z) => [z.id, z]))
  const pct = (z) => `${Math.round(z.density * 100)}%`
  // zones that change enough, the ones that get most crowded first
  const different = (moment?.change ?? [])
    .map((z) => ({ id: z.id, plan: planned[z.id], change: z, more: z.density - planned[z.id].density }))
    .filter((z) => Math.abs(z.more) >= NOTE_FROM)
    .sort((a, b) => b.more - a.more)

  const notes = moment && (result.closed_gate
    ? view === 'change' ? { [result.closed_gate]: { text: t('whatif.closed'), alert: true }, [result.other_gate]: { text: t('whatif.everyone') } } : null
    : Object.fromEntries(different.filter((z) => Math.max(z.plan.density, z.change.density) >= 0.5).map((z) => [z.id, { text: pct(z[view]), alert: z[view].level === 'high' }])))

  return { options, gates: GATES, change, setChange, result, failed, index, setIndex, view, setView, moment, different, pct, notes, zones: moment?.[view] }
}
