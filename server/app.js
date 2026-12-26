import path from 'node:path'
import express from 'express'
import { razorpay } from './services/razorpay.js'
import { publicController } from './controllers/license.js'
import { adminController } from './controllers/admin.js'
import { adminRoutes } from './routes/admin.js'
import { publicRoutes } from './routes/api.js'
import { rejectUnsafeKeys } from './services/common.js'
import dns from "node:dns";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

export function createApp(models, env = process.env, request = fetch) {
  const grace = Number(env.GRACE_DAYS || '7')
  if (!Number.isSafeInteger(grace) || grace < 0) throw new Error('Invalid GRACE_DAYS')
  const app = express()
  app.disable('x-powered-by')
  const trustProxy = env.TRUST_PROXY !== undefined && env.TRUST_PROXY !== ''
    ? (env.TRUST_PROXY === 'true' ? true : env.TRUST_PROXY === 'false' ? false : Number.isInteger(Number(env.TRUST_PROXY)) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY)
    : (env.NODE_ENV === 'production' ? 1 : false)
  app.set('trust proxy', trustProxy)
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    })
    next()
  })
  app.get('/license-sdk.js', (req, res) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' })
    res.sendFile(path.join(import.meta.dirname, 'public/license-sdk.js'))
  })
  const gateway = razorpay(env, request)
  app.use('/api', rejectUnsafeKeys, publicRoutes(publicController(models, gateway, grace, env)))
  app.use('/api/admin', express.json({ limit: '16kb' }), rejectUnsafeKeys, adminRoutes(adminController(models, grace, env), env))
  app.use(express.static(path.resolve(import.meta.dirname, '../client/dist')))
  app.use((req, res) => res.sendStatus(404))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const conflict = err.code === 11000 || err.name === 'VersionError'
    const invalid = ['ValidationError', 'CastError', 'SyntaxError'].includes(err.name)
    const status = err.status || (conflict ? 409 : invalid ? 400 : 500)
    if (status >= 500) console.error(req.path, err.name, status)
    res.status(status).json({ error: err.expose && !err.type ? err.message : 'Request failed' })
  })
  return app
}


