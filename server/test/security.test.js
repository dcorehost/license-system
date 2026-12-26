import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { createApp } from '../app.js'

test('portal headers and concurrent stream limits', async t => {
  const License = new EventEmitter().setMaxListeners(21)
  License.findOne = async () => ({ id: 'test', __v: 1 })
  const env = { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'test-password-1234', JWT_SECRET: 'x'.repeat(32) }
  const server = createApp({ License }, env).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const response = await fetch(base + '/api/admin/clients')
  assert.equal(response.status, 401)
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const open = () => fetch(base + '/api/license/events?domain=example.com&key=test')
  const streams = await Promise.all(Array.from({ length: 20 }, open))
  assert.ok(streams.every(r => r.status === 200))
  assert.equal((await open()).status, 429)
  const removed = once(License, 'removeListener')
  await streams[0].body.cancel()
  await removed
  assert.equal((await open()).status, 200)
})

test('full 10-point security suite (auth, IDOR, injection, JWT, CORS, rate limit, session)', async t => {
  const env = {
    NODE_ENV: 'production',
    TRUST_PROXY: '1',
    ADMIN_EMAIL: 'owner@example.com',
    ADMIN_PASSWORD: 'StrongPassword-' + randomUUID(),
    JWT_SECRET: randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', ''),
    RAZORPAY_KEY_ID: 'rzp_test_key',
    RAZORPAY_KEY_SECRET: 'rzp_super_secret_' + randomUUID(),
    RAZORPAY_WEBHOOK_SECRET: 'wh_super_secret_' + randomUUID()
  }
  const makeModel = (rows = []) => ({
    find: () => ({
      select: () => ({ sort: async () => rows }),
      sort: async () => rows
    }),
    findById: async () => null,
    findOne: async () => null
  })
  const models = {
    Client: makeModel(),
    License: Object.assign(new EventEmitter(), makeModel()),
    Payment: makeModel([{ _id: 'p1', amount: 500000, status: 'paid' }]),
    Setting: { findOne: async () => null }
  }
  const server = createApp(models, env).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const req = (path, opts = {}) => fetch(base + path, opts)

  // 1 & 3. Auth bypass & API authorization on every admin route
  for (const [method, path] of [
    ['GET', '/api/admin/clients'],
    ['POST', '/api/admin/clients'],
    ['GET', '/api/admin/licenses'],
    ['POST', '/api/admin/licenses'],
    ['GET', '/api/admin/payments'],
    ['GET', '/api/admin/support'],
    ['PATCH', '/api/admin/support'],
    ['GET', '/api/admin/locations/countries'],
    ['POST', '/api/admin/logout']
  ]) {
    assert.equal((await req(path, { method })).status, 401, method + ' ' + path)
  }

  // 2. IDOR / invalid object IDs
  const loginRes = await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
  })
  assert.equal(loginRes.status, 200)
  const { token } = await loginRes.json()
  const auth = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  assert.equal((await req('/api/admin/licenses/not-an-id', { headers: auth })).status, 400)
  assert.equal((await req('/api/admin/payments?licenseId=not-an-id', { headers: auth })).status, 400)

  // 4. NoSQL injection & prototype pollution keys blocked
  assert.equal((await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
    body: JSON.stringify({ email: { $ne: '' }, password: { $ne: '' } })
  })).status, 400)
  assert.equal((await req('/api/license/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'abc', domain: 'example.com', '$where': '1==1' })
  })).status, 400)
  assert.equal((await req('/api/license/check?domain=example.com&key[$ne]=x')).status, 400)

  // 5. JWT security (expired, wrong secret, wrong issuer/audience, unsigned)
  const expired = jwt.sign({ sub: 'admin', jti: randomUUID() }, env.JWT_SECRET, {
    algorithm: 'HS256', expiresIn: -10, issuer: 'license-system', audience: 'license-admin'
  })
  const wrongSecret = jwt.sign({ sub: 'admin', jti: randomUUID() }, 'y'.repeat(32), {
    algorithm: 'HS256', expiresIn: '1h', issuer: 'license-system', audience: 'license-admin'
  })
  const wrongIss = jwt.sign({ sub: 'admin', jti: randomUUID() }, env.JWT_SECRET, {
    algorithm: 'HS256', expiresIn: '1h', issuer: 'other', audience: 'license-admin'
  })
  const algNone = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from('{"sub":"admin","jti":"fake"}').toString('base64url') + '.'
  for (const bad of [expired, wrongSecret, wrongIss, algNone, 'garbage']) {
    assert.equal((await req('/api/admin/clients', { headers: { Authorization: 'Bearer ' + bad } })).status, 401)
  }

  // 6. CORS misconfiguration & origin spoofing
  const adminCors = await req('/api/admin/clients', { headers: { ...auth, Origin: 'https://evil.example' } })
  assert.equal(adminCors.headers.get('access-control-allow-origin'), null)
  const pubCors = await req('/api/license/check?domain=example.com&key=abc', { headers: { Origin: 'https://evil-example.com' } })
  assert.equal(pubCors.headers.get('access-control-allow-credentials'), null)
  assert.equal(pubCors.status, 403)
  assert.equal((await req('/api/license/check?domain=example.com&key=abc', { headers: { Origin: 'https://example.com.evil.com' } })).status, 403)

  // 7. Rate limiting with per-IP trust proxy
  for (let i = 0; i < 10; i++) {
    const r = await req('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.5' },
      body: JSON.stringify({ email: env.ADMIN_EMAIL, password: 'wrong-password' })
    })
    assert.equal(r.status, 401)
  }
  assert.equal((await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.5' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password: 'wrong-password' })
  })).status, 429)
  // Different IP is NOT locked out (proves trust proxy works)
  assert.equal((await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.6' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
  })).status, 200)

  // 8. Password reset endpoints do not exist
  assert.equal((await req('/api/admin/reset-password', { method: 'POST' })).status, 401)
  assert.equal((await req('/api/admin/forgot-password', { method: 'POST' })).status, 401)
  assert.equal((await req('/api/admin/reset-password', { method: 'POST', headers: auth })).status, 404)
  assert.equal((await req('/api/reset-password', { method: 'POST' })).status, 404)

  // 9. Sensitive data exposure check
  const supportBody = await (await req('/api/admin/support', { headers: auth })).text()
  for (const secret of [env.JWT_SECRET, env.ADMIN_PASSWORD, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET]) {
    assert.ok(!supportBody.includes(secret))
  }

  // 10. Session security — logout revokes JWT immediately on the server
  assert.equal((await req('/api/admin/clients', { headers: auth })).status, 200)
  assert.equal((await req('/api/admin/logout', { method: 'POST', headers: auth })).status, 204)
  assert.equal((await req('/api/admin/clients', { headers: auth })).status, 401)
})
