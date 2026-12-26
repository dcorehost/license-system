import jwt from 'jsonwebtoken'
import { createHash, timingSafeEqual } from 'node:crypto'
import { requireValue } from '../services/common.js'

const digest = value => createHash('sha256').update(value).digest()

export function adminAuth(env) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET } = env
  const local = env.NODE_ENV === 'development' && env.HOST === '127.0.0.1'
  const minimum = local ? 8 : 12
  const configured = ADMIN_EMAIL && ADMIN_PASSWORD?.length >= minimum && JWT_SECRET?.length >= 32
  if (!configured) console.warn('Admin login requires ADMIN_EMAIL, ADMIN_PASSWORD (' + minimum + '+ characters) and JWT_SECRET (32+ characters).')
  return {
    login(req, res) {
      requireValue(configured, 503, 'Admin credentials not configured')
      const { email, password } = req.body || {}
      requireValue(typeof email === 'string' && typeof password === 'string'
        && timingSafeEqual(digest(email), digest(ADMIN_EMAIL))
        && timingSafeEqual(digest(password), digest(ADMIN_PASSWORD)), 401, 'Invalid credentials')
      res.json({ token: jwt.sign({ sub: 'admin' }, JWT_SECRET, { expiresIn: '1h', algorithm: 'HS256' }) })
    },
    protect(req, res, next) {
      requireValue(configured, 503)
      try {
        const token = /^Bearer (\S+)$/.exec(req.get('authorization'))?.[1]
        jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], subject: 'admin' })
      } catch {
        return res.sendStatus(401)
      }
      next()
    }
  }
}

