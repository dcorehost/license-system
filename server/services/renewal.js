import { prices, months, normalizePlan } from './plans.js'
import { DAY } from '../models/index.js'
import { requireValue } from './common.js'

export function renewals({ Payment, License }, gateway) {
  const creating = new Map()

  async function create(license, plan) {
    const licenseId = license._id
    const filter = { licenseId, status: 'pending' }
    const pending = await Payment.findOne(filter)
    const canonicalPlan = normalizePlan(plan)
    const amount = prices(license)[canonicalPlan]
    requireValue(Number.isSafeInteger(amount), 400, 'Plan not available for this license')
    if (pending?.plan === canonicalPlan && pending.amount === amount) return pending
    const order = await gateway.order(amount)
    requireValue(order.id && order.amount === amount && order.currency === 'INR', 502)
    try {
      if (pending) {
        const updated = await Payment.updateOne({ _id: pending._id, status: 'pending' }, { status: 'superseded' })
        requireValue(updated.modifiedCount, 409)
      }
      return await Payment.create({ licenseId, amount, plan: canonicalPlan, razorpayOrderId: order.id })
    } catch (error) {
      if (error.code !== 11000) throw error
      const winner = await Payment.findOne(filter)
      if (!winner) throw error
      requireValue(winner.plan === canonicalPlan && winner.amount === amount, 409)
      return winner
    }
  }

  async function order(license, plan) {
    const canonicalPlan = normalizePlan(plan)
    const running = creating.get(license.id)
    if (running) {
      const current = await running
      if (current.plan === canonicalPlan) return current
    }
    const task = create(license, canonicalPlan).finally(() => creating.delete(license.id))
    creating.set(license.id, task)
    return task
  }

  async function settle(entity) {
    requireValue(typeof entity?.order_id === 'string' && typeof entity.id === 'string')
    const row = await Payment.findOne({ razorpayOrderId: entity.order_id })
    if (!row) return false
    requireValue(entity.status === 'captured' && entity.currency === 'INR' && entity.amount === row.amount, 409)
    if (row.status === 'paid') {
      requireValue(row.razorpayPaymentId === entity.id, 409)
      return true
    }
    requireValue(row.status !== 'superseded', 409, 'Order was replaced by a newer checkout')
    // Commit the order marker and extension together. A retry can finish
    // the payment record even if the process stopped between the two writes.
    const startDate = { $max: ['$expiryDate', '$NOW'] }
    const expiryDate = row.plan
      ? { $dateAdd: { startDate, unit: 'month', amount: months(row.plan), timezone: 'Asia/Kolkata' } }
      : { $add: [startDate, row.termDays * DAY] }
    const result = await License.updateOne(
      { _id: row.licenseId, appliedOrders: { $ne: row.razorpayOrderId } },
      [{ $set: {
        expiryDate,
        ...(row.plan ? { plan: row.plan } : {}),
        appliedOrders: { $concatArrays: ['$appliedOrders', [row.razorpayOrderId]] },
        status: 'active',
        __v: { $add: ['$__v', 1] }
      } }], { updatePipeline: true }
    )
    if (!result.matchedCount) {
      requireValue(await License.exists({ _id: row.licenseId, appliedOrders: row.razorpayOrderId }), 409)
    }
    if (result.modifiedCount) License.emit('renewalChange', String(row.licenseId))
    await Payment.updateOne({ _id: row._id, status: { $ne: 'paid' } }, {
      $set: { status: 'paid', paidAt: new Date(), razorpayPaymentId: entity.id }
    })
    return true
  }
  return { order, settle }
}
