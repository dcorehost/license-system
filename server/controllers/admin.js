import { extendDate, months, prices } from '../services/plans.js'
import { requireValue, state } from '../services/common.js'
import { getCountries, getCities, getStates } from '../services/locations.js'

export function adminController({ Client, License, Payment }, grace) {
  const fields = new Map([
    [Client, ['name', 'company', 'taxId', 'countryCode', 'email', 'phone', 'address1', 'address2', 'city', 'state', 'country', 'pincode']],
    [License, ['clientId', 'domain', 'plan', 'amount', 'startDate', 'expiryDate', 'sixMonthAmount', 'renewalMessage']]
  ])

  function present(doc) {
    const data = doc.toObject()
    delete data.__v
    if (doc instanceof License) {
      data.prices = prices(doc)
      if (data.plan !== '6 months') data.plan = '1 year'
      data.status = state(doc, grace)
      delete data.appliedOrders
    }
    return data
  }

  async function find(Model, id) {
    const doc = await Model.findById(id)
    requireValue(doc, 404, 'Record not found')
    return doc
  }

  async function save(doc, input) {
    requireValue(input && typeof input === 'object')
    for (const key of fields.get(doc.constructor)) {
      if (Object.hasOwn(input, key)) doc.set(key, input[key])
    }
    if (doc instanceof License) {
      requireValue(!Object.hasOwn(input, 'termDays'), 400, 'Use a renewal plan')
      if (!doc.isNew && !Object.hasOwn(input,'plan') && !['1 year','6 months'].includes(doc.plan)) doc.plan = '1 year'
      months(doc.plan)
      if (doc.isNew) doc.expiryDate = extendDate(doc.startDate, doc.plan)
      if (doc.isNew || Object.hasOwn(input, 'sixMonthAmount')) requireValue(doc.sixMonthAmount >= 100, 400, 'Enter both prices')
    }
    await doc.validate()
    if (doc instanceof License) {
      requireValue(await Client.exists({ _id: doc.clientId }), 404, 'Client not found')
      requireValue(doc.expiryDate > doc.startDate, 400, 'Expiry must follow start')
      if (!doc.isNew && ['amount', 'sixMonthAmount', 'clientId', 'domain'].some(k => doc.isModified(k))) {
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
      const plan = req.body?.plan
      months(plan)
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
      requireValue(licenseId === undefined || typeof licenseId === 'string')
      res.json(await Payment.find(licenseId ? { licenseId } : {}).sort({ createdAt: -1 }))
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
