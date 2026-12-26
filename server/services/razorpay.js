import { createHmac, timingSafeEqual } from 'node:crypto'
import { requireValue } from './common.js'

function verify(secret, data, signature) {
  requireValue(secret, 503)
  requireValue(typeof signature === 'string' && /^[a-f0-9]{64}$/.test(signature), 403)
  const expected = createHmac('sha256', secret).update(data).digest()
  requireValue(timingSafeEqual(expected, Buffer.from(signature, 'hex')), 403)
}

export function razorpay(env, request) {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret, RAZORPAY_WEBHOOK_SECRET: webhook } = env
  if (key && secret && !webhook) {
    console.warn('RAZORPAY_WEBHOOK_SECRET is missing — payment webhooks will return 503.')
  }
  async function api(path, body) {
    requireValue(key && secret, 503, 'Checkout unavailable')
    const headers = { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64') }
    if (body) headers['Content-Type'] = 'application/json'
    const response = await request('https://api.razorpay.com/v1/' + path, {
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      headers,
      signal: AbortSignal.timeout(12000),
      ...(body ? { body: JSON.stringify(body) } : {})
    })
    if (!response.ok) {
      const detail = await response.json().catch(() => null)
      console.error('Razorpay error:', path, response.status, detail?.error?.code || '', detail?.error?.description || '')
      requireValue(false, 502, detail?.error?.description || 'Payment provider request failed')
    }
    return response.json()
  }
  return {
    key,
    ready: Boolean(key && secret),
    order: amount => api('orders', { amount, currency: 'INR' }),
    payment: id => api('payments/' + id),
    verifyCheckout: (order, id, sig) => verify(secret, order + '|' + id, sig),
    verifyWebhook: (raw, sig) => verify(webhook, raw, sig)
  }
}
