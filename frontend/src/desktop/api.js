// Data of the Command Center. Always the real server (no mocks): same address and same demo clock as the phone app.
import { API_BASE, ApiError, getDemo } from '../api.js'

export async function get(path, params = {}) {
  const demo = getDemo()
  const q = new URLSearchParams(params)
  if (demo.offset) q.set('demo_offset', demo.offset)
  if (demo.rain) q.set('demo_rain', demo.rain)
  let res
  try {
    res = await fetch(`${API_BASE}${path}${q.size ? `?${q}` : ''}`)
  } catch {
    throw new ApiError('offline', 'Server not reachable')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || !body) throw new ApiError(body?.error?.code ?? 'internal_error', body?.error?.message ?? res.statusText)
  return body
}
