import jwt from 'jsonwebtoken'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { requireValue } from '../services/common.js'

const digest = value => createHash('sha256').update(value).digest()
const JWT_ISSUER = 'license-system'
const JWT_AUDIENCE = 'license-admin'

export function adminAuth(env) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET } = env
  const local = env.NODE_ENV === 'development' && env.HOST === '127.0.0.1'
  const minimum = local ? 8 : 12
  const configured = ADMIN_EMAIL && ADMIN_PASSWORD?.length >= minimum && JWT_SECRET?.length >= 32
  if (!configured) console.warn('Admin login requires ADMIN_EMAIL, ADMIN_PASSWORD (' + minimum + '+ characters) and JWT_SECRET (32+ characters).')

  const revoked = new Map()
  function prune() {
    const now = Date.now()
    for (const [jti, expMs] of revoked) {
      if (expMs <= now) revoked.delete(jti)
    }
  }

  return {
    login(req, res) {
      requireValue(configured, 503, 'Admin credentials not configured')
      const { email, password } = req.body || {}
      requireValue(typeof email === 'string' && typeof password === 'string'
        && timingSafeEqual(digest(email), digest(ADMIN_EMAIL))
        && timingSafeEqual(digest(password), digest(ADMIN_PASSWORD)), 401, 'Invalid credentials')
      const token = jwt.sign(
        { sub: 'admin', jti: randomUUID() },
        JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256', issuer: JWT_ISSUER, audience: JWT_AUDIENCE }
      )
      res.json({ token })
    },
    logout(req, res) {
      prune()
      const payload = req.adminToken
      if (payload?.jti && payload?.exp) {
        revoked.set(payload.jti, payload.exp * 1000)
      }
      res.sendStatus(204)
    },
    protect(req, res, next) {
      requireValue(configured, 503)
      try {
        prune()
        const token = /^Bearer (\S+)$/.exec(req.get('authorization'))?.[1]
        const payload = jwt.verify(token, JWT_SECRET, {
          algorithms: ['HS256'],
          subject: 'admin',
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE
        })
        if (!payload?.jti || revoked.has(payload.jti)) return res.sendStatus(401)
        req.adminToken = payload
      } catch {
        return res.sendStatus(401)
      }
      next()
    }
  }
}

