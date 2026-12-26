import { Schema } from 'mongoose'
import { randomBytes } from 'node:crypto'
import { isIP } from 'node:net'

export const DAY = 86400000
export const PLAN_MONTHS = [1, 3, 6, 12, 24, 36, 48, 60]
export const PLAN_LABELS = PLAN_MONTHS.map(m => m === 1 ? '1 month' : m + ' months')
export const PLAN_ENUM = [...PLAN_LABELS, '1 year']
export function validHost(host) {
  return typeof host === 'string' && host.length <= 253 &&
    (isIP(host) || host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))
}
const string = { type: String, required: true, trim: true, maxlength: 200 }
const optionalString = { type: String, trim: true, maxlength: 200, default: '' }
const amount = { type: Number, required: true, min: 100, validate: Number.isSafeInteger }
const ref = name => ({ type: Schema.Types.ObjectId, ref: name, required: true, index: true })
const options = { timestamps: true, optimisticConcurrency: true }
const client = new Schema({
  name: string,
  company: optionalString,
  taxId: optionalString,
  countryCode: { type: String, trim: true, maxlength: 20, default: '' },
  email: { ...string, lowercase: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  phone: string,
  address1: string,
  address2: optionalString,
  city: string,
  state: string,
  country: string,
  pincode: { type: String, required: true, trim: true, maxlength: 20 }
}, options)

const license = new Schema({
  licenseKey: { type: String, unique: true, default: () => randomBytes(24).toString('hex') },
  clientId: ref('Client'),
  domain: { ...string, lowercase: true, validate: validHost },
  renewalMessage: { type: String, trim: true, maxlength: 500, default: '' },
  plan: { type: String, enum: PLAN_ENUM, required: true },
  amount,
  sixMonthAmount: { ...amount, required: false },
  startDate: { type: Date, default: Date.now, required: true },
  expiryDate: { type: Date, required: true },
  status: { type: String, enum: ['active','grace','expired','suspended'], default: 'active' },
  lastCheckedAt: Date,
  appliedOrders: { type: [String], default: [] }
}, options)

const payment = new Schema({
  licenseId: ref('License'),
  razorpayOrderId: { ...string, unique: true },
  razorpayPaymentId: { type: String, unique: true, sparse: true },
  amount, plan: { type: String, enum: PLAN_ENUM },
  termDays: Number, // Only used to settle orders issued before plan selection.

  status: { type: String, enum: ['pending','paid','superseded'], default: 'pending' },
  paidAt: Date
}, options)
payment.index({ licenseId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } })

const setting = new Schema({
  key: { type: String, required: true, unique: true, trim: true, maxlength: 50 },
  supportEmail: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
  supportPhone: { type: String, trim: true, maxlength: 40, default: '' },
  supportVisible: { type: Boolean, default: true }
}, options)

export async function models(db) {
  const Client = db.model('Client', client)
  const License = db.model('License', license)
  const Payment = db.model('Payment', payment)
  const Setting = db.model('Setting', setting)
  await Promise.all([Client.init(), License.init(), Payment.init(), Setting.init()])
  return { Client, License, Payment, Setting }
}
