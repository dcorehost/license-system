import { DAY } from '../models/index.js'

export function requireValue(ok, status = 400, message = 'Invalid request') {
  if (!ok) throw Object.assign(new Error(message), { status, expose: true })
}

export function state(license, graceDays, now = Date.now()) {
  if (license.status === 'suspended') return 'suspended'
  const remaining = license.expiryDate.getTime() - now
  if (remaining > 0) return 'active'
  return remaining + graceDays * DAY > 0 ? 'grace' : 'expired'
}
