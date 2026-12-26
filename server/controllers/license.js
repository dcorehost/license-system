import { prices, months, normalizePlan } from '../services/plans.js'
import { DAY, validHost } from '../models/index.js'
import { getSupport, requireValue, state } from '../services/common.js'
import { renewals } from '../services/renewal.js'

export function publicController(models, gateway, grace, env = process.env) {
  const { License, Payment, Setting } = models
  if (License?.setMaxListeners && License.getMaxListeners?.() !== 21) License.setMaxListeners(0)
  const renewal = renewals(models, gateway)
  const streams = new Map()
  let total = 0

  async function lookup(req, input) {
    const { key, domain } = input || {}
    requireValue(typeof key === 'string' && key.length > 0 && key.length <= 128 && validHost(domain))
    const host = domain.toLowerCase()
    if (req.headers.origin) {
      const origin = URL.parse(req.headers.origin)
      requireValue(origin && ['https:', 'http:'].includes(origin.protocol) && origin.hostname === host, 403, 'Origin does not match license domain')
    }
    const license = await License.findOne({ licenseKey: key, domain: host })
    requireValue(license, 403, 'License or domain invalid')
    return license
  }

  function info(license, support = { email: '', phone: '', visible: false }) {
    return {
      status: state(license, grace),
      renewalMessage: license.renewalMessage,
      version: license.__v,
      expiryDate: license.expiryDate,
      graceEndsAt: new Date(license.expiryDate.getTime() + grace * DAY),
      daysLeft: Math.ceil((license.expiryDate - Date.now()) / DAY),
      renewUrl: '/api/license/create-order',
      prices: prices(license),
      plan: normalizePlan(license.plan),
      supportEmail: support.visible ? support.email : '',
      supportPhone: support.visible ? support.phone : '',
      supportVisible: Boolean(support.visible)
    }
  }

  return {
    async events(req, res) {
      const license = await lookup(req, req.query)
      if (res.destroyed) return
      const ip = req.ip
      const count = streams.get(ip) || 0
      if (count >= 20 || total >= 1000) return res.sendStatus(429)
      streams.set(ip, count + 1)
      total++
      res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
      res.write('retry: 15000\ndata: ' + license.__v + '\n\n')
      const changed = id => {
        if (id === license.id) res.write('data: refresh\n\n')
      }
      const refreshAll = () => res.write('data: refresh\n\n')
      const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000)
      License.on('renewalChange', changed)
      License.on('supportChange', refreshAll)
      res.on('close', () => {
        total--
        const remaining = streams.get(ip) - 1
        if (remaining) streams.set(ip, remaining)
        else streams.delete(ip)
        clearInterval(heartbeat)
        License.off('renewalChange', changed)
        License.off('supportChange', refreshAll)
      })
    },
    async check(req, res) {
      const license = await lookup(req, req.query)
      const data = info(license, await getSupport(Setting, env))
      await License.updateOne({ _id: license._id, __v: license.__v }, {
        $set: { status: data.status, lastCheckedAt: new Date() }
      })
      res.json(data)
    },
    async order(req, res) {
      const license = await lookup(req, req.body)
      requireValue(license.status === 'suspended' || info(license).daysLeft <= 7, 409, 'Renewal opens 7 days before expiry or while suspended')
      const { plan } = req.body
      months(plan)
      requireValue(gateway.ready, 503, "Razorpay is not configured")
      const row = await renewal.order(license, plan)
      res.json({ keyId: gateway.key, orderId: row.razorpayOrderId, plan: row.plan, amount: row.amount, currency: 'INR' })
    },
    async verify(req, res) {
      const license = await lookup(req, req.body)
      const { razorpay_order_id: order, razorpay_payment_id: id, razorpay_signature: sig } = req.body
      requireValue(typeof order === 'string' && typeof id === 'string' && /^pay_[a-zA-Z0-9]+$/.test(id))
      const row = await Payment.findOne({ licenseId: license._id, razorpayOrderId: order })
      requireValue(row, 403)
      gateway.verifyCheckout(row.razorpayOrderId, id, sig)
      const payment = await gateway.payment(id)
      requireValue(payment.id === id && payment.order_id === order && await renewal.settle(payment), 409)
      res.json(info(await License.findById(license._id), await getSupport(Setting, env)))
    },
    async webhook(req, res) {
      requireValue(Buffer.isBuffer(req.body))
      gateway.verifyWebhook(req.body, req.get('x-razorpay-signature'))
      const event = JSON.parse(req.body)
      if (event.event === 'payment.captured') await renewal.settle(event.payload?.payment?.entity)
      res.sendStatus(200)
    }
  }
}

