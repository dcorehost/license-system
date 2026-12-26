import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'

export default function ClientFields({ item, field }) {
  const [countries, setCountries] = useState([])
  const [cities, setCities] = useState([])
  const [states, setStates] = useState([])
  const [country, setCountry] = useState(item.country || '')
  const [city, setCity] = useState(item.city || '')
  const [state, setState] = useState(item.state || '')
  const [countryCode, setCountryCode] = useState(item.countryCode || '')
  const [loadingCountries, setLoadingCountries] = useState(true)
  const [loadingCities, setLoadingCities] = useState(Boolean(item.country))
  const [loadingStates, setLoadingStates] = useState(Boolean(item.country && item.city))
  const [locationError, setLocationError] = useState('')
  const autoSelectState = useRef(!item._id)

  const phoneCodes = useMemo(() => {
    const seen = new Set()
    const list = []
    for (const c of countries) {
      if (c.phonecode && !seen.has(c.phonecode)) {
        seen.add(c.phonecode)
        list.push(c.phonecode)
      }
    }
    if (countryCode && !seen.has(countryCode)) list.push(countryCode)
    return list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }, [countries, countryCode])

  useEffect(() => {
    let live = true
    api('locations/countries')
      .then(list => {
        if (!live) return
        setCountries(list)
        if (item.country && !item.countryCode) {
          const match = list.find(c => c.name.toLowerCase() === item.country.trim().toLowerCase())
          if (match?.phonecode) setCountryCode(match.phonecode)
        }
        setLocationError('')
      })
      .catch(e => { if (live) setLocationError(e.message) })
      .finally(() => { if (live) setLoadingCountries(false) })
    return () => { live = false }
  }, [item.country, item.countryCode])

  useEffect(() => {
    if (!country) return
    let live = true
    api('locations/cities?country=' + encodeURIComponent(country))
      .then(list => {
        if (!live) return
        setCities(list)
        setLocationError('')
      })
      .catch(e => { if (live) setLocationError(e.message) })
      .finally(() => { if (live) setLoadingCities(false) })
    return () => { live = false }
  }, [country])

  const useCityInput = Boolean(country && !loadingCities && cities.length === 0)

  useEffect(() => {
    if (!country || (!city && !useCityInput)) return
    let live = true
    const qs = 'country=' + encodeURIComponent(country) + (city && !useCityInput ? '&city=' + encodeURIComponent(city) : '')
    api('locations/states?' + qs)
      .then(list => {
        if (!live) return
        setStates(list)
        if (autoSelectState.current && list.length && !useCityInput) {
          setState(list[0].name)
          autoSelectState.current = false
        }
        setLocationError('')
      })
      .catch(e => { if (live) setLocationError(e.message) })
      .finally(() => { if (live) setLoadingStates(false) })
    return () => { live = false }
  }, [country, city, useCityInput])

  function handleCountryChange(event) {
    const next = event.target.value
    setCountry(next)
    setCity('')
    setState('')
    setCities([])
    setStates([])
    setLoadingCities(Boolean(next))
    setLoadingStates(false)
    autoSelectState.current = true
    const match = countries.find(c => c.name === next)
    setCountryCode(match?.phonecode || '')
  }

  function handleCityChange(event) {
    const next = event.target.value
    setCity(next)
    setState('')
    setStates([])
    setLoadingStates(Boolean(country && next))
    autoSelectState.current = true
  }

  const countryOptions = useMemo(() => {
    if (!country || countries.some(c => c.name === country)) return countries
    return [{ name: country, isoCode: country, phonecode: countryCode }, ...countries]
  }, [countries, country, countryCode])

  const cityOptions = useMemo(() => {
    if (!city || !cities.length || cities.includes(city)) return cities
    return [city, ...cities]
  }, [cities, city])

  const stateOptions = useMemo(() => {
    if (!state || !states.length || states.some(s => s.name === state)) return states
    return [{ name: state, isoCode: state }, ...states]
  }, [states, state])

  const useStateInput = Boolean(country && (city || useCityInput) && !loadingStates && states.length === 0)

  return <div className="grid sm:grid-cols-2 gap-4">
    <div className="sm:col-span-2">{field('name', 'Client name', 'text', item.name, { maxLength: 200, autoComplete: 'name' })}</div>
    {field('company', 'Company (optional)', 'text', item.company, { required: false, maxLength: 200, autoComplete: 'organization' })}
    {field('taxId', 'Tax ID (optional)', 'text', item.taxId, { required: false, maxLength: 200, placeholder: 'e.g. GST / VAT / EIN' })}
    <div className="sm:col-span-2">{field('email', 'Email', 'email', item.email, { maxLength: 200, autoComplete: 'email' })}</div>
    <label>Country
      <select required name="country" value={country} onChange={handleCountryChange} disabled={loadingCountries && !country}>
        <option value="">{loadingCountries ? 'Loading countries…' : 'Select country'}</option>
        {countryOptions.map(c => <option key={c.isoCode} value={c.name}>{c.name}</option>)}
      </select>
    </label>
    <label>City
      {useCityInput ? (
        <input required name="city" type="text" value={city} onChange={e => setCity(e.target.value)} maxLength={200} autoComplete="address-level2" placeholder="Enter city"/>
      ) : (
        <select required name="city" value={city} onChange={handleCityChange} disabled={!country || loadingCities}>
          <option value="">{!country ? 'Select country first' : loadingCities ? 'Loading cities…' : 'Select city'}</option>
          {cityOptions.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      )}
    </label>
    <label>State
      {useStateInput ? (
        <input required name="state" type="text" value={state} onChange={e => setState(e.target.value)} maxLength={200} autoComplete="address-level1" placeholder="Enter state"/>
      ) : (
        <select required name="state" value={state} onChange={e => setState(e.target.value)} disabled={!country || (!city && !useCityInput) || loadingStates}>
          <option value="">{!country ? 'Select country first' : !city && !useCityInput ? 'Select city first' : loadingStates ? 'Loading states…' : 'Select state'}</option>
          {stateOptions.map(s => <option key={s.isoCode} value={s.name}>{s.name}</option>)}
        </select>
      )}
    </label>
    {field('pincode', 'Pincode', 'text', item.pincode, { maxLength: 20, autoComplete: 'postal-code' })}
    <label className="sm:col-span-2">Phone number
      <div className="flex gap-2 mt-1.5">
        <select name="countryCode" aria-label="Country code" className="w-28! shrink-0" value={countryCode} onChange={e => setCountryCode(e.target.value)}>
          <option value="">Code</option>
          {phoneCodes.map(code => <option key={code} value={code}>{code}</option>)}
        </select>
        <input required name="phone" type="tel" defaultValue={item.phone ?? ''} maxLength={200} autoComplete="tel-national"
          className="flex-1 min-w-0 border border-[#d8dbe7] rounded-[10px] bg-white px-[13px] py-[11px] font-normal"/>
      </div>
    </label>
    <div className="sm:col-span-2">{field('address1', 'Address 1', 'text', item.address1, { maxLength: 200, autoComplete: 'address-line1' })}</div>
    <div className="sm:col-span-2">{field('address2', 'Address 2 (optional)', 'text', item.address2, { required: false, maxLength: 200, autoComplete: 'address-line2' })}</div>
    {locationError && <p role="alert" className="sm:col-span-2 m-0!">{locationError}</p>}
  </div>
}
