import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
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
