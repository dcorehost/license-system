import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { rejectUnsafeKeys } from '../services/common.js'

export function publicRoutes(controller) {
  const router = express.Router()
  const limit = count => rateLimit({ windowMs: 60000, limit: count, standardHeaders: 'draft-7', legacyHeaders: false })
  router.post('/razorpay/webhook', limit(120), express.raw({ type: 'application/json', limit: '256kb' }), controller.webhook)
  router.use(['/license', '/payment'], cors({ methods: ['GET', 'POST'] }), express.json({ limit: '8kb' }), rejectUnsafeKeys)
  router.get('/license/events', limit(60), controller.events)
  router.get('/license/check', limit(60), controller.check)
  router.post('/license/create-order', limit(10), controller.order)
  router.post('/payment/verify', limit(30), controller.verify)
  return router
}
