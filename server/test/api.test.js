import { extendDate, months, prices } from '../services/plans.js'
import { resolveSdkOrigin } from '../services/common.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { models, DAY } from '../models/index.js'
import { createApp } from '../app.js'

test('admin CRUD, domain, grace, checkout and concurrent capture retries', async t => {
  const db = await mongoose.createConnection('mongodb://127.0.0.1:' + (process.env.TEST_MONGO_PORT || 27017) + '/license_test_' + randomUUID(), {
    serverSelectionTimeoutMS: 5000
  }).asPromise()
  t.after(async () => {
    try { await db.dropDatabase() } finally { await db.close() }
  })
  const store = await models(db)
  const env = {
    ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: randomUUID(), JWT_SECRET: randomUUID(),
    RAZORPAY_KEY_ID: 'key', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_WEBHOOK_SECRET: 'webhook'
  }
  const payment = { id: 'pay_test', order_id: 'order_test', amount: 499900, currency: 'INR', status: 'authorized' }
  const app = createApp(store, env, async (url, opts) => Response.json(
    url.endsWith('/orders') ? { id: JSON.parse(opts.body).amount === 250000 ? 'order_half' : 'order_test', ...JSON.parse(opts.body) } : payment
  ))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  let token
  async function call(path, body, expected = 200, method = body ? 'POST' : 'GET', headers = {}) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...headers }
    })
    const text = await response.text()
    assert.equal(response.status, expected, path + ' ' + response.status + ' ' + text)
    return text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text
  }
  await call('admin/clients', undefined, 401)
  token = (await call('admin/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })).token
  const countries = await call('admin/locations/countries')
  const india = countries.find(c => c.name === 'India')
  assert.equal(india?.phonecode, '+91')
  const inCities = await call('admin/locations/cities?country=India')
  assert.ok(inCities.includes('Bengaluru'))
  const kaStates = await call('admin/locations/states?country=India&city=Bengaluru')
  assert.deepEqual(kaStates.map(s => s.name), ['Karnataka'])
  const springfieldStates = await call('admin/locations/states?country=United+States&city=Springfield')
  assert.ok(springfieldStates.length > 1)
  await call('admin/locations/cities', undefined, 400)
  const initialSupport = await call('admin/support')
  assert.ok(initialSupport.sdkOrigin.startsWith('http://'))
  await call('admin/support', { email: 'not-an-email', phone: '123', visible: true }, 400, 'PATCH')
  await call('admin/support', { email: 'help@example.com', phone: '123' }, 400, 'PATCH')
  await call('admin/support', { email: 'help@example.com', phone: '1'.repeat(41), visible: true }, 400, 'PATCH')
  const savedSupport = await call('admin/support', { email: 'help@example.com', phone: '+91 9876543210', visible: true }, 200, 'PATCH')
  assert.equal(savedSupport.email, 'help@example.com')
  assert.equal(savedSupport.phone, '+91 9876543210')
  assert.equal(savedSupport.visible, true)
  const client = await call('admin/clients', {
    name: 'Alice', countryCode: '+91', email: 'a@example.com', phone: '123',
    address1: '123 Main St', city: 'Mumbai', state: 'Maharashtra', country: 'India', pincode: '400001'
  }, 201)
  assert.equal(client.countryCode, '+91')
  assert.equal(client.company, '')
  assert.equal(client.taxId, '')
  assert.equal(client.address2, '')
  const updatedClient = await call('admin/clients/' + client._id, {
    company: 'Acme Corp', taxId: '27ABCDE1234F1Z5', address2: 'Floor 4'
  }, 200, 'PATCH')
  assert.equal(updatedClient.company, 'Acme Corp')
  assert.equal(updatedClient.taxId, '27ABCDE1234F1Z5')
  assert.equal(updatedClient.address2, 'Floor 4')
  await call('admin/clients', { name: 'Bob', email: 'b@example.com', phone: '456' }, 400)
  const domain = 'example.com'
  const date = days => new Date(Date.now() + days * DAY)
  const invalidCases = [
    [{ domain: 'https://bad.example.com', clientId: client._id, plan: '3 months', amount: 150000 }, 'hostname'],
    [{ domain: 'bad.example.com', clientId: client._id, plan: '2 months', amount: 150000 }, '1, 3, 6, 12, 24, 36, 48, or 60 months'],
    [{ domain: 'bad.example.com', clientId: client._id, plan: '3 months', amount: 99 }, 'at least ₹1'],
    [{ domain: 'bad.example.com', clientId: client._id, plan: '3 months', amount: 150.5 }, 'at least ₹1'],
    [{ domain: 'bad.example.com', clientId: 'not-an-id', plan: '3 months', amount: 150000 }, 'valid client'],
    [{ domain: 'bad.example.com', clientId: client._id, plan: '3 months', amount: 150000, startDate: 'bad-date' }, 'start date'],
    [{ domain: 'bad.example.com', clientId: client._id, plan: '3 months', amount: 150000, renewalMessage: 'x'.repeat(501) }, '500 characters']
  ]
  for (const [body, expected] of invalidCases) {
    const err = await call('admin/licenses', body, 400)
    assert.match(err.error, new RegExp(expected, 'i'))
  }
  const license = await call('admin/licenses', {
    domain, clientId: client._id, plan: '12 months', startDate: date(-400), expiryDate: date(-8), amount: 499900
  }, 201)
  assert.deepEqual(license.prices, { '12 months': 499900 })
  const input = { key: license.licenseKey, domain, plan: '12 months' }
  const path = 'admin/licenses/' + license._id
  const check = 'license/check?key=' + input.key + '&domain=' + domain
  await call(check, undefined, 403, 'GET', { Origin: 'https://other.example.com' })
  await call(check + '.invalid', undefined, 403)
  assert.equal((await call(check)).status, 'expired')
  const checkedSupport = await call(check)
  assert.equal(checkedSupport.supportEmail, 'help@example.com')
  assert.equal(checkedSupport.supportPhone, '+91 9876543210')
  assert.equal(checkedSupport.supportVisible, true)
  await call('admin/support', { email: 'help@example.com', phone: '+91 9876543210', visible: false }, 200, 'PATCH')
  const hiddenSupport = await call(check)
  assert.equal(hiddenSupport.supportEmail, '')
  assert.equal(hiddenSupport.supportPhone, '')
  assert.equal(hiddenSupport.supportVisible, false)
  await call(path, { renewalMessage: '  Please renew today  ' }, 200, 'PATCH')
  assert.equal((await call(check)).renewalMessage, 'Please renew today')
  await call(path, { renewalMessage: 'x'.repeat(501) }, 400, 'PATCH')
  await call(path, { renewalMessage: '' }, 200, 'PATCH')
  assert.equal((await call(check)).renewalMessage, '')
  await call(path, { expiryDate: date(-2) }, 200, 'PATCH')
  assert.equal((await call(check)).status, 'grace')
  const initial = date(30)
  await call(path, { expiryDate: initial }, 200, 'PATCH')
  await call('license/create-order', input, 409)
  const stream = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + check.replace('/check','/events'), {
    signal: AbortSignal.timeout(5000)
  })
  const reader = stream.body.getReader()
  const readEvent = async () => new TextDecoder().decode((await reader.read()).value)
  assert.match(await readEvent(), /data: \d+/)
  await call(path + '/suspend', { suspended: true })
  assert.match(await readEvent(), /data: refresh/)
  await reader.cancel()
  await call('license/create-order', {...input, plan:'2 months'}, 400)
  await call('license/create-order', {...input, plan:'6 months'}, 400)
  const order = await call('license/create-order', { ...input, amount: 1 })
  assert.equal(order.amount, 499900)
  assert.equal(order.plan, '12 months')
  const sign = (key, text) => createHmac('sha256', key).update(text).digest('hex')
  const result = { ...input, razorpay_order_id: order.orderId, razorpay_payment_id: payment.id }
  await call('payment/verify', result, 403)
  result.razorpay_signature = sign('secret', 'order_test|pay_test')
  await call('payment/verify', result, 409)
  assert.equal((await call(check)).status, 'suspended')
  payment.status = 'captured'
  const event = { event: 'payment.captured', payload: { payment: { entity: payment } } }
  await call('razorpay/webhook', event, 403)
  const hook = () => call('razorpay/webhook', event, 200, 'POST', {
    'x-razorpay-signature': sign('webhook', JSON.stringify(event))
  })
  await Promise.all([hook(), hook(), call('payment/verify', result)])
  await hook()
  const active = await call(check)
  assert.equal(active.status, 'active')
  assert.equal(active.expiryDate, extendDate(initial,'12 months').toISOString())
  assert.equal((await call('admin/payments'))[0].status, 'paid')
  await call(path + '/extend', { days: 5 }, 400)
  await call(path + '/extend', { plan: '2 months' }, 400)
  await call(path + '/extend', { plan: '24 months' })
  assert.equal((await call(check)).expiryDate, extendDate(new Date(active.expiryDate),'24 months').toISOString())
  await call(path, { plan: '1 month', amount: 150000 }, 200, 'PATCH')
  const monthly = await call(check)
  assert.equal(monthly.plan, '1 month')
  assert.deepEqual(monthly.prices, { '1 month': 150000 })
  await call(path + '/suspend', { suspended: true })
  await hook()
  assert.equal((await call(check)).status, 'suspended')
  for (let i = 0; i < 47; i++) await call(check)
  await call(check, undefined, 429)
  const oldOrder = await store.Payment.create({
    licenseId: license._id, razorpayOrderId: 'order_old_superseded', amount: 10000, plan: '1 month', status: 'superseded'
  })
  const staleEvent = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_stale', order_id: oldOrder.razorpayOrderId, amount: 10000, currency: 'INR', status: 'captured' } } } }
  await call('razorpay/webhook', staleEvent, 409, 'POST', {
    'x-razorpay-signature': sign('webhook', JSON.stringify(staleEvent))
  })
  await call(path, undefined, 204, 'DELETE')
  await call('admin/clients/' + client._id, undefined, 204, 'DELETE')
})



test('calendar month end and supported durations', () => {
  assert.deepEqual([1, 3, 6, 12, 24, 36, 48, 60].map(m => months(m === 1 ? '1 month' : m + ' months')), [1, 3, 6, 12, 24, 36, 48, 60])
  assert.equal(months('1 year'), 12)
  assert.deepEqual(prices({ plan: '1 year', amount: 500000 }), { '12 months': 500000 })
  assert.deepEqual(prices({ plan: '3 months', amount: 150000 }), { '3 months': 150000 })
  assert.equal(extendDate(new Date('2024-01-31T12:00:00Z'), '1 month').toISOString(), '2024-02-29T12:00:00.000Z')
  assert.equal(extendDate(new Date('2023-08-31T12:00:00Z'), '6 months').toISOString(), '2024-02-29T12:00:00.000Z')
  assert.equal(extendDate(new Date('2024-02-29T12:00:00Z'), '12 months').toISOString(), '2025-02-28T12:00:00.000Z')
  assert.equal(extendDate(new Date('2024-02-29T12:00:00Z'), '60 months').toISOString(), '2029-02-28T12:00:00.000Z')
  const reqDev = { protocol: 'http', get: name => name.toLowerCase() === 'host' ? 'localhost:5173' : undefined }
  assert.equal(resolveSdkOrigin(reqDev, { PORT: '3100' }), 'http://localhost:3100')
  assert.equal(resolveSdkOrigin(reqDev, { PORT: '3100', PUBLIC_API_URL: 'https://api.example.com/' }), 'https://api.example.com')
  const reqProd = { protocol: 'http', get: name => name.toLowerCase() === 'host' ? 'license.example.com' : name.toLowerCase() === 'x-forwarded-proto' ? 'https' : undefined }
  assert.equal(resolveSdkOrigin(reqProd, { PORT: '3100' }), 'https://license.example.com')
  const reqForwarded = { protocol: 'http', get: name => ({ host: '127.0.0.1:3000', 'x-forwarded-host': 'license.dcorehost.com', 'x-forwarded-proto': 'https' })[name.toLowerCase()] }
  assert.equal(resolveSdkOrigin(reqForwarded, { PORT: '3000' }), 'https://license.dcorehost.com')
  const reqSpoofed = { protocol: 'http', get: name => ({ host: 'license.dcorehost.com', 'x-forwarded-host': 'evil.com/path@x', 'x-forwarded-proto': 'javascript' })[name.toLowerCase()] }
  assert.equal(resolveSdkOrigin(reqSpoofed, { PORT: '3000' }), 'https://license.dcorehost.com')
})
