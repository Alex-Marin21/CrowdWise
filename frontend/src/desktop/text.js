import { useMemo } from 'react'
import { useI18n } from '../i18n/I18nContext.jsx'
import en from './i18n/en.json'
import ro from './i18n/ro.json'

const DICTS = { en, ro }

// Texts and numbers of the Command Center: its own ro.json / en.json, then the ones of the phone app (zone names...).
export function useText() {
  const { t: phone, lang, setLang } = useI18n()
  return useMemo(() => {
    const locale = lang === 'ro' ? 'ro-RO' : 'en-GB'
    const t = (key, vars = {}) => {
      const text = DICTS[lang][key]
      return text === undefined ? phone(key, vars) : text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`)
    }
    const number = (n, digits = 0) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    return {
      t, lang, setLang, number,
      percent: (density) => `${Math.round(density * 100)}%`,
      signed: (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + number(Math.abs(n)),
      zone: (id) => t(`zones.${id}`),
      date: (iso) => new Date(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    }
  }, [phone, lang, setLang])
}

export const clock = (iso) => iso.slice(11, 16)
export function plusMinutes(iso, minutes) {
  const d = new Date(`${iso.slice(0, 19)}Z`)
  d.setUTCMinutes(d.getUTCMinutes() + minutes)
  return d.toISOString().slice(0, 19)
}

// The sentences of a decision. The server sends only ids and numbers (backend/command.py).
// check = the last step, done by the app at the check time; staffStep = the step where the crew is counted.
export function describe(d, { t, zone, number, percent }, time, standName) {
  const check = t('cc.step.check', { time: clock(plusMinutes(time, 15)) })
  if (d.kind === 'prepare') {
    const full = d.density_now >= 0.8
    const at = (min) => clock(plusMinutes(time, min))
    const staffStep = d.staff > 0 && d.main_accesses.length > 0 && t('cc.step.staff', { n: number(d.staff), zones: d.main_accesses.map(zone).join(t('cc.and')) })
    return {
      check, staffStep,
      title: t(full ? 'cc.d.full' : 'cc.d.filling', { zone: zone(d.zone_id) }),
      why: [
        d.peak_in ? t('cc.d.full_why', { now: percent(d.density_now), peak: percent(d.density_peak), min: d.peak_in }) : t('cc.d.full_now', { now: percent(d.density_now) }),
        d.event && t('cc.d.event', { name: d.event.name, from: clock(d.event.start), to: clock(d.event.end) }),
      ].filter(Boolean).join(' '),
      steps: [
        d.at_80 > 0 && t('cc.step.full_at', { time: at(d.at_80) }),
        staffStep,
        d.controlled_access_in === 0 && t('cc.step.access_now'),
        d.controlled_access_in > 0 && t('cc.step.access', { time: at(d.controlled_access_in) }),
        check,
      ].filter(Boolean),
      effect: { label: zone(d.zone_id), before: percent(d.density_now), after: percent(d.density_peak), from: d.density_now, to: d.density_peak, max: 1.25, limit: 0.8 },
      names: [t('cc.effect.now'), d.peak_in ? t('cc.effect.in', { min: d.peak_in }) : t('cc.effect.peak_now')],
    }
  }
  if (d.kind === 'queues') {
    const min = (n) => t('cc.min', { n: number(n, 1) })
    return {
      title: t('cc.d.queues'),
      why: t('cc.d.queues_why', { longest: d.longest_before, avg: number(d.minutes_before, 1) }),
      steps: [
        t('cc.step.queues'),
        ...d.tips.slice(0, 2).map((x) => t('cc.step.tip', { from: standName(x.from_stand_id), to: standName(x.stand_id) })),
        t('cc.step.not_same', { min: number(d.minutes_same_tip, 1) }),
      ],
      effect: { label: t('cc.effect.queue'), before: min(d.minutes_before), after: min(d.minutes_after), from: d.minutes_before, to: d.minutes_after, max: Math.max(d.minutes_before * 1.25, 1) },
      names: [t('cc.effect.queue_now'), t('cc.effect.queue_app')],
    }
  }
  if (d.kind === 'rain') {
    const g = d.growth[0]
    return {
      check,
      title: t('cc.d.rain', { time: clock(d.start) }),
      why: t('cc.d.rain_why', { zone: zone(g.zone_id), peak: percent(g.density_rain), dry: percent(g.density_dry) }),
      steps: [
        ...d.growth.map((x) => t('cc.step.shelter', { zone: zone(x.zone_id), n: number(x.people) })),
        t('cc.step.announce_rain', { time: clock(d.start) }),
        check,
      ],
      effect: { label: zone(g.zone_id), before: percent(g.density_dry), after: percent(g.density_rain), from: g.density_dry, to: g.density_rain, max: 1.25, limit: 0.8 },
      names: [t('cc.effect.dry'), t('cc.effect.rain')],
    }
  }
  const { show } = d
  return {
    title: t(show.shift < 0 ? 'cc.d.show_earlier' : 'cc.d.show_later', { name: show.name, min: Math.abs(show.shift) }),
    why: t('cc.d.show_why', { saved: d.red_before - d.red_after }),
    steps: [
      t('cc.step.show', { name: show.name, from: clock(show.start), to: clock(d.new_start) }),
      t('cc.step.show_confirm', { time: clock(plusMinutes(time, 15)) }),
      t('cc.step.show_announce'),
    ],
    effect: { label: t('cc.effect.red'), before: t('cc.min', { n: d.red_before }), after: t('cc.min', { n: d.red_after }), from: d.red_before, to: d.red_after, max: d.red_before * 1.25 },
    names: [t('cc.effect.program'), t('cc.effect.new_time')],
  }
}

// The steps the organizer ticks, and how many are done. plan = { done: [step numbers], sent: crew already there }
export function progress(d, decision, plan) {
  const steps = d.steps.filter((s) => s !== d.check)
  const isDone = (i) => (steps[i] === d.staffStep ? (plan?.sent ?? 0) >= decision.staff : Boolean(plan?.done?.includes(i)))
  return { steps, isDone, done: steps.filter((_, i) => isDone(i)).length }
}
