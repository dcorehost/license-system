import { useRef, useEffect, useState } from 'react'
import { X, Copy } from 'lucide-react'
import { api, money } from './api'

const standard = { sixMonthAmount: '5000', amount: '50000' }

function local(value) {
  const d = new Date(value)
  return new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}

export default function Editor({ selection, clients, close, saved }) {
  const { kind, item = {}, action } = selection
  const license = kind === 'licenses'
  const label = license ? 'license' : 'client'
  const title = action === 'SDK' ? 'Install license' : action + ' ' + label
  const [now] = useState(Date.now)
  const [rates, setRates] = useState(() => item._id && license ? {
    sixMonthAmount: String(item.prices['6 months'] / 100),
    amount: String(item.amount / 100)
  } : standard)
  const ref = useRef(null)
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [copied, setCopied] = useState('')
  useEffect(() => { ref.current.showModal() }, [])
  const script = '<script defer src="' + location.origin + '/license-sdk.js" data-key="' + item.licenseKey + '"></script>'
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
      if (data.amount) {
        data.amount = Math.round(Number(data.amount)*100)
        data.sixMonthAmount = Math.round(Number(data.sixMonthAmount)*100)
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
  const plans = <label>{action === 'Extend' ? 'Extend by' : 'Maintenance plan'}<select name="plan" defaultValue={item.plan === '6 months' ? '6 months' : '1 year'}>
    <option value="6 months">6 months — {money(Math.round(rates.sixMonthAmount * 100))}</option>
    <option value="1 year">1 year — {money(Math.round(rates.amount * 100))}</option>
  </select></label>
  const clientForm = !license && ['Edit','Add'].includes(action)
  return <dialog ref={ref} className={clientForm ? 'dialog-wide' : undefined} onCancel={busy?e=>e.preventDefault():close}>
    <div className="flex items-center justify-between mb-5"><h2>{title}</h2><button disabled={busy} onClick={close} aria-label="Close"><X/></button></div>
    {action === 'SDK' ? <>
      <p>Place this script once on <b>{item.domain}</b>. Use your deployed HTTPS server address for production.</p>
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
        <label>Renewal message (optional)
          <textarea className="field resize-y" name="renewalMessage" rows={3} maxLength={500}
            defaultValue={item.renewalMessage || ''} placeholder="Please renew your license to continue."/>
          <span className="block mt-1 text-xs font-normal text-slate-600">Shown when suspended or expired. Leave blank for the default message. Up to 500 characters.</span>
        </label>
        <details>
          <summary className="cursor-pointer text-indigo-700 font-semibold">Edit renewal prices</summary>
          <div className="grid grid-cols-2 gap-3 my-3">
            {Object.keys(standard).map(key => <label key={key}>{key === 'amount' ? '1 year' : '6 months'} (₹)
              <input type="number" required min="1" step="0.01" name={key} value={rates[key]}
                onChange={event=>setRates({...rates,[key]:event.target.value})}/>
            </label>)}
          </div>
          <button type="button" className="link" onClick={()=>setRates(standard)}>Use standard prices</button>
        </details>
        {field('startDate','Start (local time)','datetime-local',local(item.startDate || now))}
        {item._id ? field('expiryDate','Expiry (local time)','datetime-local',local(item.expiryDate)) : <p>Initial expiry follows the selected plan. Clients can choose either plan at renewal.</p>}
      </> : <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">{field('name','Client name','text',item.name,{maxLength:200,autoComplete:'name'})}</div>
        {field('company','Company (optional)','text',item.company,{required:false,maxLength:200,autoComplete:'organization'})}
        {field('taxId','Tax ID (optional)','text',item.taxId,{required:false,maxLength:200,placeholder:'e.g. GST / VAT / EIN'})}
        {field('email','Email','email',item.email,{maxLength:200,autoComplete:'email'})}
        {field('phone','Phone number','tel',item.phone,{maxLength:200,autoComplete:'tel'})}
        <div className="sm:col-span-2">{field('address1','Address 1','text',item.address1,{maxLength:200,autoComplete:'address-line1'})}</div>
        <div className="sm:col-span-2">{field('address2','Address 2 (optional)','text',item.address2,{required:false,maxLength:200,autoComplete:'address-line2'})}</div>
        {field('city','City','text',item.city,{maxLength:200,autoComplete:'address-level2'})}
        {field('state','State','text',item.state,{maxLength:200,autoComplete:'address-level1'})}
        {field('country','Country','text',item.country,{maxLength:200,autoComplete:'country-name'})}
        {field('pincode','Pincode','text',item.pincode,{maxLength:20,autoComplete:'postal-code'})}
      </div>
      : action==='Extend' ? plans
      : <p>{action} <b>{item.domain || item.name}</b>? {action==='Delete' && 'This cannot be undone.'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex justify-end gap-2 mt-3"><button type="button" className="secondary" onClick={close} disabled={busy}>Cancel</button>
      <button disabled={busy} className={'primary '+(action==='Delete'?'bg-red-700!':'')}>{busy?'Saving…':action==='Edit'?'Save changes':title}</button></div>
    </form>}
  </dialog>
}


