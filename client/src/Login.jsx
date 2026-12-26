import { useState } from 'react'
import { ArrowRight, Layers, Eye, EyeOff, Mail, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api } from './api'

export function Brand() {
  return <div className="flex gap-3 items-center font-bold text-xl tracking-tight">
    <span className="bg-[#6953ed] rounded-xl p-2 text-white"><Layers size={23}/></span>Renewal HQ
  </div>
}
  
export default function Login({ enter }) {
  const [visible, toggle] = useState(false)
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  async function login(event) {
    event.preventDefault()
    wait(true)
    try {
      const result = await api('login','POST',Object.fromEntries(new FormData(event.target)))
      sessionStorage.setItem('admin', result.token)
      enter(true)
    } catch (e) { report(e.message) }
    finally { wait(false) }
  }
  return <main className="min-h-svh grid lg:grid-cols-2 bg-white">
    <section className="flex flex-col px-7 py-9 sm:p-14">
      <Brand/>
      <form onSubmit={login} className="w-full max-w-[390px] mx-auto my-auto py-14">
        <p className="eyebrow">Admin portal</p>
        <h1 className="text-[40px] font-bold tracking-[-.045em] mt-2">Welcome back</h1>
        <p className="text-slate-500 mb-9">Sign in to manage your website licenses.</p>
        <label>Email address<span className="field"><Mail/><input name="email" type="email" autoComplete="username" placeholder="you@company.com" required/></span></label>
        <label className="mt-5">Password<span className="field"><LockKeyhole/><input name="password" type={visible?'text':'password'} autoComplete="current-password" required placeholder="Enter your password"/>
          <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>toggle(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span></label>
        {error && <p role="alert">{error}</p>}
        <button className="primary w-full mt-7 h-12" disabled={busy}>{busy?'Signing in…':'Sign in'} <ArrowRight/></button>
      </form>
      <p className="flex gap-2 items-center text-xs text-slate-500"><ShieldCheck size={16}/> Restricted to the account owner</p>
    </section>
    <section className="art hidden lg:flex flex-col justify-end p-16 relative overflow-hidden">
      <svg viewBox="0 0 600 600" className="absolute w-full left-0 top-[36%] -translate-y-1/2" aria-hidden="true">
        {Array.from({length:48},(_,i)=><ellipse key={i} cx="300" cy="300" rx="232" ry="107" fill="none" stroke={i%4?'#b5abff':'#defeff'} strokeOpacity=".62" transform={`rotate(${i*3.75} 300 300)`}/>)}
        <circle cx="300" cy="300" r="78" fill="#ffffff12" stroke="#ffffff66"/>
        <path d="M263 300l25 25 49-50" fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      <div className="relative"><p className="eyebrow text-indigo-200!">Website maintenance</p>
      <h2 className="text-4xl font-semibold tracking-tight mt-4">Every renewal in view.</h2>
      <p className="text-indigo-100 mt-3 max-w-sm">Track expiry dates, manage client plans and follow payments from one workspace.</p></div>
    </section>
  </main>
}
