import { Country, State, City } from 'country-state-city'

function formatPhoneCode(raw) {
  if (!raw) return ''
  const first = raw.split(/\s+and\s+/i)[0].trim()
  if (!first) return ''
  return first.startsWith('+') ? first : '+' + first
}

const countries = Country.getAllCountries()
  .map(c => ({
    name: c.name,
    isoCode: c.isoCode,
    phonecode: formatPhoneCode(c.phonecode)
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

const byKey = new Map()
for (const c of countries) {
  byKey.set(c.isoCode.toLowerCase(), c)
  byKey.set(c.name.toLowerCase(), c)
}

const countryCache = new Map()

function loadCountry(input) {
  if (typeof input !== 'string') return null
  const country = byKey.get(input.trim().toLowerCase())
  if (!country) return null
  let cached = countryCache.get(country.isoCode)
  if (!cached) {
    const states = (State.getStatesOfCountry(country.isoCode) || [])
      .map(s => ({ name: s.name, isoCode: s.isoCode }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const stateNameByCode = new Map(states.map(s => [s.isoCode, s.name]))
    const rawCities = City.getCitiesOfCountry(country.isoCode) || []
    const cityStates = new Map()
    const cityNameSet = new Set()
    for (const city of rawCities) {
      const name = city.name?.trim()
      if (!name) continue
      cityNameSet.add(name)
      const stateName = stateNameByCode.get(city.stateCode)
      if (!stateName) continue
      const key = name.toLowerCase()
      let map = cityStates.get(key)
      if (!map) {
        map = new Map()
        cityStates.set(key, map)
      }
      map.set(city.stateCode, { name: stateName, isoCode: city.stateCode })
    }
    const cities = [...cityNameSet].sort((a, b) => a.localeCompare(b))
    cached = { country, states, cities, cityStates }
    countryCache.set(country.isoCode, cached)
  }
  return cached
}

export function getCountries() {
  return countries
}

export function getCities(country) {
  const data = loadCountry(country)
  return data ? data.cities : []
}

export function getStates(country, city) {
  const data = loadCountry(country)
  if (!data) return []
  if (typeof city === 'string' && city.trim()) {
    const matches = data.cityStates.get(city.trim().toLowerCase())
    if (matches && matches.size) {
      return [...matches.values()].sort((a, b) => a.name.localeCompare(b.name))
    }
  }
  return data.states
}
