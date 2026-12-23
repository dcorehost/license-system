import { requireValue } from './common.js'

export function months(plan) {
  requireValue(plan === '6 months' || plan === '1 year', 400, 'Select 6 months or 1 year')
  return plan === '6 months' ? 6 : 12
}

// Use Indian billing time, clamping the day at month end.
export function extendDate(value, plan) {
  const offset = 330 * 60000
  const date = new Date(Number(value) + offset)
  const day = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + months(plan) + 1, 0)
  date.setUTCDate(Math.min(day, date.getUTCDate()))
  return new Date(date.getTime() - offset)
}

export function prices(license) {
  return { '6 months': license.sixMonthAmount ?? Math.max(100, Math.round(license.amount / 2)), '1 year': license.amount }
}
