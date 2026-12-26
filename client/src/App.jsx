import { useEffect, useState } from 'react'
import { LayoutDashboard, Users, CreditCard, KeyRound, LifeBuoy, Mail, Phone, LogOut, Plus, Search, RefreshCw, Clock3, ArrowUpRight, Pencil, CodeXml, CalendarPlus, Pause, Play, Trash2, ShieldCheck } from 'lucide-react'
import Login, { Brand } from './Login'
import Editor from './Editor'
import Support from './Support'
import { api, date, money, soon } from './api'

const nav = { Overview: LayoutDashboard, Clients: Users, Licenses: KeyRound, Payments: CreditCard, Support: LifeBuoy }
const headings = {
  clients: ['Client','Email','Phone','Address','Licenses','Actions'],
  licenses: ['Website','Client','Plan','Expiry','Status','Actions'],
  payments: ['Website','Razorpay order / payment','Amount','Status','Paid on']
}

export default function App() {
  const [signed, enter] = useState(!!sessionStorage.getItem('admin'))
  return signed ? <Dashboard/> : <Login enter={enter}/>
}

function Dashboard() {
  const [page, change] = useState('Overview')
  const [query, search] = useState('')
  const [filter, choose] = useState('All')
  const [selection, edit] = useState(null)
  const [data, setData] = useState(null)
  const [error, report] = useState('')
  const [revision, refresh] = useState(0)
  const overview = page === 'Overview'
  const supportPage = page === 'Support'
  const kind = overview || supportPage ? 'licenses' : page.toLowerCase()
  const { clients=[], licenses=[], payments=[], support=null } = data || {}
  const showSupport = Boolean(support?.visible && (support.email || support.phone))
  const clientMap = new Map(clients.map(c=>[c._id,c]))
  const licenseMap = new Map(licenses.map(l=>[l._id,l]))
  const expiring = licenses.filter(soon)
  const attention = licenses.filter(l=>soon(l) || ['expired','grace'].includes(l.status))
  const revenue = payments.reduce((sum,p)=>sum+(p.status==='paid'?p.amount:0),0)
  function go(name, status='All') { change(name); choose(status); search('') }
  function reload() { report(''); refresh(n=>n+1) }
  function add() {
    if (kind==='licenses' && !clients.length) { go('Clients'); edit({kind:'clients',action:'Add'}) }
    else edit({kind,action:'Add'})
  }
  useEffect(()=>{
    let live = true
    function load() {
      Promise.all(['clients','licenses','payments','support'].map(path=>api(path)))
        .then(([clients, licenses, payments, support])=>{
          if (live) { setData({clients, licenses, payments, support}); report('') }
        }).catch(e=>{ if (live) report(e.message) })
    }
    load()
    const interval = setInterval(load,60000)
    return ()=>{live=false;clearInterval(interval)}
  },[revision])

  const rows = overview ? [...attention].sort((a,b)=>Date.parse(a.expiryDate)-Date.parse(b.expiryDate))
    : (data?.[kind] || []).filter(row=>{
      const content = [row.name,row.company,row.taxId,row.countryCode,row.email,row.phone,row.address1,row.address2,row.city,row.state,row.country,row.pincode,
        row.domain,row.plan,row.licenseKey,row.razorpayPaymentId,
        row.razorpayOrderId,clientMap.get(row.clientId)?.name,licenseMap.get(row.licenseId)?.domain]
      return (filter==='All' || (filter==='Expiring soon'?soon(row):row.status===filter)) &&
        content.join(' ').toLowerCase().includes(query.trim().toLowerCase())
    })

  function actions(item) {
    function action(name, icon) {
      return <button title={name} aria-label={name} onClick={()=>edit({kind,item,action:name})}>{icon}</button>
    }
    return <div className="actions">
      {kind==='licenses' && action('SDK',<CodeXml/>)}
      {action('Edit',<Pencil/>)}
      {kind==='licenses' && <>{action('Extend',<CalendarPlus/>)}
        {item.status==='suspended'?action('Resume',<Play/>):action('Suspend',<Pause/>)}</>}
      {action('Delete',<Trash2/>)}
    </div>
  }
  function badge(item) {
    const status = soon(item)?'Expiring soon':item.status
    return <span className={'badge '+(soon(item)?'soon':status)}>{status}</span>
  }

  return <div className="min-h-svh lg:pl-60">
    <aside className="lg:fixed lg:inset-y-0 left-0 lg:w-60 text-white bg-[#171931] flex flex-col p-4 lg:py-8">
      <div className="flex justify-between px-2"><Brand/>
        <button className="lg:hidden" aria-label="Log out" onClick={logout}><LogOut/></button></div>
      <nav className="flex lg:flex-col gap-1 mt-5 lg:mt-12">
        {Object.entries(nav).map(([name,Icon])=><button key={name} onClick={()=>go(name)} className={page===name?'selected':''}><Icon size={19}/>{name}</button>)}
      </nav>
      {showSupport && <div className="hidden lg:grid gap-2 mt-auto mb-3 p-3.5 rounded-xl bg-white/8 text-xs text-slate-200">
        <span className="font-semibold text-white uppercase tracking-wider text-[10px]">Contact support</span>
        {support.email && <a className="flex items-center gap-2 hover:text-white break-all" href={'mailto:'+support.email}><Mail size={14} className="shrink-0"/>{support.email}</a>}
        {support.phone && <a className="flex items-center gap-2 hover:text-white" href={'tel:'+support.phone}><Phone size={14} className="shrink-0"/>{support.phone}</a>}
      </div>}
      <button className={'hidden lg:flex gap-3 p-3 text-slate-300 hover:text-white' + (showSupport ? '' : ' mt-auto')} onClick={logout}><LogOut size={18}/> Sign out</button>
    </aside>
    <main className="max-w-[1500px] mx-auto p-4 sm:p-8 xl:p-12">
      <header className="flex justify-between items-center gap-3 flex-wrap mb-8">
        <div><p className="eyebrow">Admin workspace</p><h1 className="text-3xl font-bold tracking-tight mt-1">{page}</h1></div>
        <div className="flex gap-2"><button className="secondary" onClick={reload} aria-label="Refresh"><RefreshCw/></button>
        {!supportPage && kind!=='payments' && <button disabled={!data} className="primary" onClick={add}><Plus/>{kind==='clients'|| !clients.length?'Add client':'Add license'}</button>}</div>
      </header>
      {error && <p role="alert">{error} Use Refresh to retry.</p>}
      {!data && !error && <p>Loading workspace…</p>}
      {data && supportPage && <Support support={support} updated={next=>setData(prev=>({...prev, support: next}))}/>}
      {data && !supportPage && <>
        {showSupport && <div className="lg:hidden card p-4 mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700">
          <span className="font-semibold text-slate-900">Contact support</span>
          {support.email && <a className="flex items-center gap-1.5 text-indigo-700 hover:underline break-all" href={'mailto:'+support.email}><Mail size={15}/>{support.email}</a>}
          {support.phone && <a className="flex items-center gap-1.5 text-indigo-700 hover:underline" href={'tel:'+support.phone}><Phone size={15}/>{support.phone}</a>}
        </div>}
        {overview && <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5 mb-8">
          {[
            ['Clients',clients.length,Users,'Clients','All'],
            ['Active licenses',licenses.filter(l=>l.status==='active').length,ShieldCheck,'Licenses','active'],
            ['Expiring in 7 days',expiring.length,Clock3,'Licenses','Expiring soon'],
            ['Total collected',money(revenue),CreditCard,'Payments','paid']
          ].map(([name,value,Icon,target,status])=>
            <button key={name} className="stat card" onClick={()=>go(target,status)}>
              <div className="flex justify-between items-center"><Icon/><ArrowUpRight size={16}/></div>
              <strong className="block mt-6 text-2xl font-bold break-all">{value}</strong>{name}
            </button>)}
        </div>}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap gap-3 justify-between items-center p-5">
            <h2>{overview?'Renewals to review':page==='Payments'?'Payment history':'All '+kind} <span className="text-slate-400 text-sm">({rows.length})</span></h2>
            {overview ? <button className="link" onClick={()=>go('Licenses')}>All licenses <ArrowUpRight/></button> :
              <div className="flex gap-2 flex-wrap"><span className="field"><Search/><input type="search" placeholder={'Search '+kind} value={query} onChange={e=>search(e.target.value)}/></span>
              {kind!=='clients' && <select aria-label="Filter by status" className="w-auto! capitalize" value={filter} onChange={e=>choose(e.target.value)}>
                {(kind==='licenses'?['All','active','Expiring soon','grace','expired','suspended']:['All','paid','pending','superseded']).map(s=><option key={s}>{s}</option>)}
              </select>}</div>}
          </div>
          {rows.length ? <div className="overflow-auto"><table><thead><tr>{headings[kind].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(item=><tr key={item._id}>
            {kind==='clients'?<>
              <td>{item.name}{(item.company || item.taxId) && <small>{[item.company, item.taxId && 'Tax ID: ' + item.taxId].filter(Boolean).join(' · ')}</small>}</td>
              <td>{item.email}</td><td>{[item.countryCode, item.phone].filter(Boolean).join(' ')}</td>
              <td>{[item.address1, item.address2].filter(Boolean).join(', ') || '—'}
                {(item.city || item.state || item.country || item.pincode) && <small>{[[item.city, item.state, item.country].filter(Boolean).join(', '), item.pincode].filter(Boolean).join(' - ')}</small>}</td>
              <td>{licenses.filter(l=>l.clientId===item._id).length}</td><td>{actions(item)}</td>
            </>:kind==='licenses'?<>
              <td>{item.domain}</td><td>{clientMap.get(item.clientId)?.name}</td><td>{item.plan}<small>{money(item.amount)}</small></td>
              <td>{date(item.expiryDate)}</td><td>{badge(item)}</td><td>{actions(item)}</td>
            </>:<>
              <td>{licenseMap.get(item.licenseId)?.domain || 'Deleted license'}</td>
              <td>{item.razorpayOrderId}<small>{item.razorpayPaymentId}</small></td><td>{money(item.amount)}<small>{item.plan}</small></td>
              <td>{badge(item)}</td><td>{item.paidAt?date(item.paidAt):'—'}</td>
            </>}
          </tr>)}</tbody></table></div> :
            <div className="text-center py-16 text-slate-500 px-3 border-t border-slate-100">
              <KeyRound className="mx-auto text-indigo-500 mb-4" size={32}/>
              {overview ? !clients.length?'Add your first client to start issuing licenses.':!licenses.length?'Create a license to track its renewal here.':'No upcoming or overdue renewals.' : 'No '+kind+' found.'}
            </div>}
        </section>
      </>}
    </main>
    {selection && <Editor key={selection.action} selection={selection} clients={clients} sdkOrigin={support?.sdkOrigin} close={()=>edit(null)} saved={item=>{
      edit(item?{kind:'licenses',action:'SDK',item}:null)
      reload()
      if (item) go('Licenses')
    }}/>}
  </div>
}

async function logout() {
  try { await api('logout', 'POST') } catch { /* Clear local session even if offline. */ }
  sessionStorage.removeItem('admin')
  location.reload()
}
