import { useRef, useEffect, useState } from 'react'
import { X, Copy } from 'lucide-react'
import { api } from './api'
import ClientFields from './ClientFields'

const PLANS = [1, 3, 6, 12, 24, 36, 48, 60].map(m => m === 1 ? '1 month' : m + ' months')
const toPlan = value => value === '1 year' ? '12 months' : PLANS.includes(value) ? value : '12 months'

function local(value) {
  const d = new Date(value)
  return new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}

export default function Editor({ selection, clients, sdkOrigin, close, saved }) {
  const { kind, item = {}, action } = selection
  const license = kind === 'licenses'
  const label = license ? 'license' : 'client'
  const title = action === 'SDK' ? 'Install license' : action + ' ' + label
  const [now] = useState(Date.now)
  const [amount, setAmount] = useState(() => item._id && license ? String(item.amount / 100) : '')
  const ref = useRef(null)
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [copied, setCopied] = useState('')
  useEffect(() => { ref.current.showModal() }, [])
  const isLocal = value => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(value || '')
  const base = (sdkOrigin && (!isLocal(sdkOrigin) || isLocal(location.origin)) ? sdkOrigin : location.origin).replace(/\/+$/, '')
  const script = '<script defer src="' + base + '/license-sdk.js" data-key="' + item.licenseKey + '"></script>'
  async function copy(name, value) {
    try { await navigator.clipboard.writeText(value); setCopied(name) }
    catch { report('Select and copy the text manually.') }
  }
  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.target))
    wait(true)
    try {
      let path = kind + (item._id ? '/' + item._id : '')
      let method = item._id ? 'PATCH' : 'POST'
      if (action === 'Delete') method = 'DELETE'
      if (action === 'Extend' || action === 'Suspend' || action === 'Resume') {
        path += action === 'Extend' ? '/extend' : '/suspend'
        method = 'POST'
        if (action !== 'Extend') data.suspended = action === 'Suspend'
      }
      if (license && ['Add', 'Edit'].includes(action)) {
        data.domain = (data.domain || '').trim().toLowerCase()
        if (!data.domain || /[\s/:]/.test(data.domain) || data.domain.includes('_')) {
          report('Enter a valid website hostname without http://, path, or port (e.g. example.com).')
          wait(false)
          return
        }
        const rawAmount = (data.amount || '').trim()
        const paise = /^\d+(\.\d{1,2})?$/.test(rawAmount) ? Math.round(Number(rawAmount) * 100) : NaN
        if (!Number.isSafeInteger(paise) || paise < 100) {
          report('Enter a valid payment amount of at least ₹1 (up to 2 decimal places).')
          wait(false)
          return
        }
        data.amount = paise
        for (const key of ['startDate','expiryDate']) {
          if (!data[key]) continue
          if (item[key] && local(item[key]) === data[key]) delete data[key]
          else data[key] = new Date(data[key]).toISOString()
        }
      }
      const result = await api(path, method, data)
      saved(action === 'Add' && license ? result : null)
    } catch (e) { report(e.message); wait(false) }
  }
  const field = (name, text, type='text', value=item[name], props={}) =>
    <label>{text}<input required name={name} type={type} defaultValue={value ?? ''} {...props}/></label>
  const plans = <label>{action === 'Extend' ? 'Extend by' : 'Duration (months)'}<select required name="plan" defaultValue={toPlan(item.plan)}>
    {PLANS.map(plan => <option key={plan} value={plan}>{plan}</option>)}
  </select></label>
  const clientForm = !license && ['Edit','Add'].includes(action)
  return <dialog ref={ref} className={clientForm ? 'dialog-wide' : undefined} onCancel={busy?e=>e.preventDefault():close}>
    <div className="flex items-center justify-between mb-5"><h2>{title}</h2><button disabled={busy} onClick={close} aria-label="Close"><X/></button></div>
    {action === 'SDK' ? <>
      <p>Place this script once on <b>{item.domain}</b>. It loads from your backend URL (<b>{base}</b>). For production HTTPS, set <code>PUBLIC_API_URL</code> on the server or proxy <code>/license-sdk.js</code> and <code>/api</code> on your frontend domain.</p>
      {Object.entries({'License key': item.licenseKey, 'Embed code': script}).map(([name, value])=>
        <div key={name} className="mt-5"><div className="flex justify-between items-center">{name}
        <button className="link" onClick={()=>copy(name,value)}><Copy/>{copied===name?'Copied':'Copy'}</button></div>
        <code className="block break-all p-3 rounded-lg bg-slate-100 mt-2">{value}</code></div>)}
      {error && <p role="alert">{error}</p>}
    </> : <form className="grid gap-4" onSubmit={submit}>
      {['Edit','Add'].includes(action) ? license ? <>
        <label>Client<select required name="clientId" defaultValue={item.clientId || ''}><option value="">Choose a client</option>
          {clients.map(c=><option key={c._id} value={c._id}>{c.name}{c.company ? ' (' + c.company + ')' : ''} · {c.email}</option>)}</select></label>
        {field('domain','Website hostname','text',item.domain,{placeholder:'example.com',pattern:'[^/: ]+'})}
        {plans}
        <label>Payment amount (₹)
          <input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" name="amount"
            value={amount} onChange={event=>setAmount(event.target.value)}
            placeholder="Enter manual amount (e.g. 5000)"/>
          <span className="block mt-1 text-xs font-normal text-slate-600">Manual amount this client will pay for each renewal period.</span>
        </label>
        <label>Renewal message (optional)
          <textarea className="field resize-y" name="renewalMessage" rows={3} maxLength={500}
            defaultValue={item.renewalMessage || ''} placeholder="Please renew your license to continue."/>
          <span className="block mt-1 text-xs font-normal text-slate-600">Shown when suspended or expired. Leave blank for the default message. Up to 500 characters.</span>
        </label>
        {field('startDate','Start (local time)','datetime-local',local(item.startDate || now))}
        {item._id ? field('expiryDate','Expiry (local time)','datetime-local',local(item.expiryDate)) : <p>Initial expiry follows the start date and selected duration. When it finishes, the client renews for that duration at the amount entered above.</p>}
      </> : <ClientFields item={item} field={field}/>
      : action==='Extend' ? plans
      : <p>{action} <b>{item.domain || item.name}</b>? {action==='Delete' && 'This cannot be undone.'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex justify-end gap-2 mt-3"><button type="button" className="secondary" onClick={close} disabled={busy}>Cancel</button>
      <button disabled={busy} className={'primary '+(action==='Delete'?'bg-red-700!':'')}>{busy?'Saving…':action==='Edit'?'Save changes':title}</button></div>
    </form>}
  </dialog>
}


