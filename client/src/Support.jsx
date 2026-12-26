import { useState } from 'react'
import { Mail, Phone, Eye, EyeOff, CheckCircle2 } from 'lucide-react'
import { api } from './api'

export default function Support({ support, updated }) {
  const [email, setEmail] = useState(support?.email || '')
  const [phone, setPhone] = useState(support?.phone || '')
  const [visible, setVisible] = useState(Boolean(support?.visible))
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const [saved, setSaved] = useState(false)

  async function submit(event) {
    event.preventDefault()
    wait(true)
    report('')
    setSaved(false)
    try {
      const result = await api('support', 'PATCH', {
        email: email.trim(),
        phone: phone.trim(),
        visible
      })
      setEmail(result.email)
      setPhone(result.phone)
      setVisible(result.visible)
      updated(result)
      setSaved(true)
    } catch (e) {
      report(e.message)
    } finally {
      wait(false)
    }
  }

  return <div className="grid xl:grid-cols-5 gap-6">
    <section className="card p-6 xl:col-span-3">
      <h2 className="mb-1">Contact support settings</h2>
      <p className="text-slate-500 mb-6">Manage the support email and phone number shown in the admin panel and on client websites via the embed script.</p>
      <form className="grid gap-4" onSubmit={submit}>
        <label className={'flex items-center justify-between gap-4 border rounded-xl p-4 cursor-pointer ' + (visible ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/50')}>
          <span>
            <span className="flex items-center gap-2 font-semibold text-slate-800">
              {visible ? <Eye size={17} className="text-emerald-600"/> : <EyeOff size={17} className="text-amber-600"/>}
              {visible ? 'Visible (shown on admin panel & client script)' : 'Hidden (check to show on admin panel & client script)'}
            </span>
            <span className="block text-xs font-normal text-slate-600 mt-0.5">
              {visible ? 'Contact support is shown on the admin panel and client websites.' : 'Contact support is hidden from the admin panel and client websites.'}
            </span>
          </span>
          <input type="checkbox" name="visible" checked={visible} onChange={e => { setVisible(e.target.checked); setSaved(false) }}
            className="w-5! h-5! accent-[#614ae1] m-0! shrink-0"/>
        </label>
        <label>Support email
          <input name="email" type="email" maxLength={200} value={email}
            onChange={e => { setEmail(e.target.value); setSaved(false) }}
            placeholder="support@example.com"/>
        </label>
        <label>Support phone number
          <input name="phone" type="tel" maxLength={40} value={phone}
            onChange={e => { setPhone(e.target.value); setSaved(false) }}
            placeholder="+91 98765 43210"/>
        </label>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status" className="flex items-center gap-2 text-emerald-700 bg-emerald-50 p-3 rounded-xl font-medium">
          <CheckCircle2 size={17}/> Contact support settings saved.
        </p>}
        <div className="flex justify-end mt-2">
          <button disabled={busy} className="primary">{busy ? 'Saving…' : 'Save support settings'}</button>
        </div>
      </form>
    </section>

    <div className="grid gap-6 xl:col-span-2 content-start">
      <section className="card p-6">
        <p className="eyebrow mb-2">Live preview</p>
        {visible && (email.trim() || phone.trim()) ? <div className="grid gap-3 mt-3">
          {email.trim() && <div className="flex items-center gap-3 text-slate-700"><Mail size={17} className="text-indigo-600 shrink-0"/><span className="break-all">{email.trim()}</span></div>}
          {phone.trim() && <div className="flex items-center gap-3 text-slate-700"><Phone size={17} className="text-indigo-600 shrink-0"/><span>{phone.trim()}</span></div>}
        </div> : <p className="text-slate-500 mt-2">
          {visible ? 'Add an email or phone number to display contact support.' : 'Contact support is currently hidden.'}
        </p>}
      </section>

      {support?.sdkOrigin && <section className="card p-6">
        <p className="eyebrow mb-2">Backend SDK URL</p>
        <p className="text-slate-500 text-xs mb-3">All generated embed scripts automatically use this URL.</p>
        <code className="block break-all p-3 rounded-lg bg-slate-100 text-xs text-slate-700">{(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(support.sdkOrigin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(location.origin) ? location.origin : support.sdkOrigin)}/license-sdk.js</code>
      </section>}
    </div>
  </div>
}
