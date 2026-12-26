import { isValidObjectId } from 'mongoose'
import { validHost } from '../models/index.js'
import { extendDate, normalizePlan, prices } from '../services/plans.js'
import { getSupport, requireValue, resolveSdkOrigin, state } from '../services/common.js'
import { getCountries, getCities, getStates } from '../services/locations.js'

const validDate = v =>
  (v instanceof Date || (typeof v === 'string' && v.trim() !== '') || typeof v === 'number') &&
  !Number.isNaN(new Date(v).getTime())

export function adminController({ Client, License, Payment, Setting }, grace, env = process.env) {
  const fields = new Map([
    [Client, ['name', 'company', 'taxId', 'countryCode', 'email', 'phone', 'address1', 'address2', 'city', 'state', 'country', 'pincode']],
    [License, ['clientId', 'domain', 'plan', 'amount', 'startDate', 'expiryDate', 'sixMonthAmount', 'renewalMessage']]
  ])

  function present(doc) {
    const data = doc.toObject()
    delete data.__v
    if (doc instanceof License) {
      data.prices = prices(doc)
      data.plan = normalizePlan(data.plan)
      data.status = state(doc, grace)
      delete data.appliedOrders
    }
    return data
  }

  async function find(Model, id) {
    requireValue(typeof id === 'string' && isValidObjectId(id), 400, 'Invalid record ID')
    const doc = await Model.findById(id)
    requireValue(doc, 404, 'Record not found')
    return doc
  }

  async function save(doc, input) {
    requireValue(input && typeof input === 'object')
    if (doc instanceof License) {
      requireValue(!Object.hasOwn(input, 'termDays'), 400, 'Use a renewal plan')
      if (Object.hasOwn(input, 'clientId')) {
        requireValue(isValidObjectId(input.clientId), 400, 'Choose a valid client')
      }
      if (Object.hasOwn(input, 'domain')) {
        const domain = typeof input.domain === 'string' ? input.domain.trim().toLowerCase() : ''
        requireValue(validHost(domain), 400, 'Enter a valid website hostname without http://, path, or port (e.g. example.com)')
        input = { ...input, domain }
      }
      if (Object.hasOwn(input, 'amount')) {
        requireValue(Number.isSafeInteger(input.amount) && input.amount >= 100, 400, 'Enter a valid payment amount of at least ₹1')
      }
      if (Object.hasOwn(input, 'renewalMessage')) {
        requireValue(typeof input.renewalMessage === 'string' && input.renewalMessage.trim().length <= 500, 400, 'Renewal message must be 500 characters or fewer')
      }
      for (const key of ['startDate', 'expiryDate']) {
        if (Object.hasOwn(input, key)) {
          requireValue(validDate(input[key]), 400, key === 'startDate' ? 'Enter a valid start date' : 'Enter a valid expiry date')
        }
      }
    }
    for (const key of fields.get(doc.constructor)) {
      if (Object.hasOwn(input, key)) doc.set(key, input[key])
    }
    if (doc instanceof License) {
      requireValue(doc.clientId, 400, 'Choose a client')
      requireValue(doc.domain && validHost(doc.domain), 400, 'Enter a valid website hostname without http://, path, or port (e.g. example.com)')
      doc.plan = normalizePlan(doc.plan)
      requireValue(Number.isSafeInteger(doc.amount) && doc.amount >= 100, 400, 'Enter a valid payment amount of at least ₹1')
      if (doc.isNew) doc.expiryDate = extendDate(doc.startDate, doc.plan)
    }
    await doc.validate()
    if (doc instanceof License) {
      requireValue(await Client.exists({ _id: doc.clientId }), 404, 'Client not found')
      requireValue(doc.expiryDate > doc.startDate, 400, 'Expiry must follow start')
      if (!doc.isNew && ['amount', 'plan', 'sixMonthAmount', 'clientId', 'domain'].some(k => doc.isModified(k))) {
        requireValue(!await Payment.exists({ licenseId: doc._id, status: 'pending' }), 409, 'Open checkout exists')
      }
      doc.status = state(doc, grace)
    }
    await doc.save()
    if (doc instanceof License) License.emit('renewalChange', doc.id)
    return present(doc)
  }

  function crud(Model) {
    return {
      list: async (req, res) => res.json((await Model.find().sort({ createdAt: -1 })).map(present)),
      read: async (req, res) => res.json(present(await find(Model, req.params.id))),
      create: async (req, res) => res.status(201).json(await save(new Model(), req.body)),
      update: async (req, res) => res.json(await save(await find(Model, req.params.id), req.body)),
      async remove(req, res) {
        const doc = await find(Model, req.params.id)
        if (Model === Client) {
          requireValue(!await License.exists({ clientId: doc._id }), 409, 'Client has licenses')
        } else {
          requireValue(!await Payment.exists({ licenseId: doc._id, status: 'pending' }), 409, 'Open checkout exists')
        }
        await doc.deleteOne()
        res.sendStatus(204)
      }
    }
  }

  return {
    clients: crud(Client),
    licenses: crud(License),
    async extend(req, res) {
      const plan = normalizePlan(req.body?.plan)
      const license = await find(License, req.params.id)
      license.plan = plan
      license.expiryDate = extendDate(Math.max(Date.now(), license.expiryDate), plan)
      res.json(await save(license, {}))
    },
    async suspend(req, res) {
      requireValue(typeof req.body?.suspended === 'boolean')
      const license = await find(License, req.params.id)
      license.status = req.body.suspended ? 'suspended' : 'active'
      res.json(await save(license, {}))
    },
    async payments(req, res) {
      const { licenseId } = req.query
      requireValue(licenseId === undefined || (typeof licenseId === 'string' && isValidObjectId(licenseId)), 400, 'Invalid license ID')
      res.json(await Payment.find(licenseId ? { licenseId } : {}).select('-__v').sort({ createdAt: -1 }))
    },
    support: {
      read: async (req, res) => {
        const support = await getSupport(Setting, env)
        res.json({ ...support, sdkOrigin: resolveSdkOrigin(req, env) })
      },
      update: async (req, res) => {
        requireValue(req.body && typeof req.body === 'object')
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
        const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : ''
        requireValue(typeof req.body.visible === 'boolean', 400, 'Choose whether to show or hide contact support')
        requireValue(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid support email')
        requireValue(email.length <= 200, 400, 'Support email must be 200 characters or fewer')
        requireValue(phone.length <= 40, 400, 'Support phone number must be 40 characters or fewer')
        const doc = await Setting.findOneAndUpdate(
          { key: 'support' },
          { $set: { supportEmail: email, supportPhone: phone, supportVisible: req.body.visible } },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        )
        License.emit('supportChange')
        res.json({
          email: doc.supportEmail || '',
          phone: doc.supportPhone || '',
          visible: Boolean(doc.supportVisible),
          sdkOrigin: resolveSdkOrigin(req, env)
        })
      }
    },
    locations: {
      countries: (req, res) => res.json(getCountries()),
      cities: (req, res) => {
        const { country } = req.query
        requireValue(typeof country === 'string' && country.trim().length > 0 && country.length <= 200)
        res.json(getCities(country))
      },
      states: (req, res) => {
        const { country, city } = req.query
        requireValue(typeof country === 'string' && country.trim().length > 0 && country.length <= 200)
        requireValue(city === undefined || (typeof city === 'string' && city.length <= 200))
        res.json(getStates(country, city))
      }
    }
  }
}
