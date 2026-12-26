import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { adminAuth } from '../middleware/auth.js'

export function adminRoutes(controller, env) {
  const router = Router()
  const { login, protect } = adminAuth(env)
  router.post('/login', rateLimit({ windowMs: 900000, limit: 10 }), login)
  router.use(protect)
  for (const name of ['clients', 'licenses']) {
    const handlers = controller[name]
    router.route('/' + name).get(handlers.list).post(handlers.create)
    router.route('/' + name + '/:id').get(handlers.read).patch(handlers.update).delete(handlers.remove)
  }
  router.post('/licenses/:id/extend', controller.extend)
  router.post('/licenses/:id/suspend', controller.suspend)
  router.get('/payments', controller.payments)
  router.get('/support', controller.support.read)
  router.patch('/support', controller.support.update)
  router.get('/locations/countries', controller.locations.countries)
  router.get('/locations/cities', controller.locations.cities)
  router.get('/locations/states', controller.locations.states)
  return router
}
