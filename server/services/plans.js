import { PLAN_MONTHS } from '../models/index.js'
import { requireValue } from './common.js'

export function months(plan) {
  if (plan === '1 year') return 12
  const match = typeof plan === 'string' && /^(\d+)\s+months?$/.exec(plan.trim())
  const count = match ? Number(match[1]) : 0
  requireValue(
    PLAN_MONTHS.includes(count) && plan.trim() === (count === 1 ? '1 month' : count + ' months'),
    400,
    'Select 1, 3, 6, 12, 24, 36, 48, or 60 months'
  )
  return count
}

export function normalizePlan(plan) {
  const count = months(plan)
  return count === 1 ? '1 month' : count + ' months'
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
  return { [normalizePlan(license.plan)]: license.amount }
}
