// Small display helpers. No crowd math here: the server computes everything.
export const LEVEL_COLOR = { low: '#22c55e', medium: '#f59e0b', high: '#ef4444' }

export function addMinutes(isoTime, minutes) {
  const d = new Date(isoTime) // ISO without timezone = local time
  d.setMinutes(d.getMinutes() + minutes)
  return d
}

export function hhmm(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function alertText(t, alert, zoneState) {
  return t(alert.message_key, {
    zone: t(`zones.${alert.zone_id}`),
    pct: zoneState ? Math.round(zoneState.density * 100) : '',
    minutes: alert.in_minutes,
  })
}

// walking meters ≈ walk_minutes × 70 m/min (same speed as graph.json)
export const walkMeters = (walkMinutes) => Math.round((walkMinutes * 70) / 10) * 10
