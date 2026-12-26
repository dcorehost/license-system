import { DAY, validHost } from '../models/index.js'

export function requireValue(ok, status = 400, message = 'Invalid request') {
  if (!ok) throw Object.assign(new Error(message), { status, expose: true })
}

export function state(license, graceDays, now = Date.now()) {
  if (license.status === 'suspended') return 'suspended'
  const remaining = license.expiryDate.getTime() - now
  if (remaining > 0) return 'active'
  return remaining + graceDays * DAY > 0 ? 'grace' : 'expired'
}

export async function getSupport(Setting, env = process.env) {
  const email = (env.SUPPORT_EMAIL || '').trim()
  const phone = (env.SUPPORT_PHONE || '').trim()
  const fallback = { email, phone, visible: Boolean(email || phone) }
  if (!Setting?.findOne) return fallback
  const doc = await Setting.findOne({ key: 'support' })
  if (!doc) return fallback
  return {
    email: doc.supportEmail || '',
    phone: doc.supportPhone || '',
    visible: Boolean(doc.supportVisible)
  }
}

function safeHost(raw) {
  const value = (raw || '').split(',')[0].trim()
  const match = /^(\[[^\]]+\]|[^:/\s]+)(?::(\d{1,5}))?$/.exec(value)
  if (!match) return ''
  const hostname = match[1].replace(/^\[|\]$/g, '')
  const port = match[2] ? Number(match[2]) : null
  if (!validHost(hostname)) return ''
  if (port !== null && (port < 1 || port > 65535)) return ''
  return match[1] + (port !== null ? ':' + port : '')
}

export function resolveSdkOrigin(req, env = process.env) {
  const configured = (env.PUBLIC_API_URL || env.SDK_ORIGIN || '').trim().replace(/\/+$/, '')
  if (configured) return configured
  const port = String(env.PORT || 3100)
  const host = safeHost(req.get('x-forwarded-host')) || safeHost(req.get('host'))
  if (!host) return ''
  const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim().toLowerCase()
  const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : 'https'
  if (/^(localhost|127\.0\.0\.1):\d+$/i.test(host) && !host.endsWith(':' + port)) {
    return proto + '://' + host.split(':')[0] + ':' + port
  }
  return proto + '://' + host
}
