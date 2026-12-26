(() => {
  const script = document.currentScript
  const key = script?.dataset.key
  const domain = location.hostname
  if (!key || !domain || !script.src || window.__maintenanceSDK) return
  window.__maintenanceSDK = true
  const api = new URL(script.src).origin + '/api/'
  const id = 'maintenance:v3:' + domain + ':' + key
  const day = 86400000
  let box, timer, busy, dismissed, events
  const query = new URLSearchParams({ key, domain })

  const CSS = `
    *,*::before,*::after{box-sizing:border-box}
    :host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
    .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:11px;font:600 14px/1 inherit;cursor:pointer;transition:background .15s,transform .1s,box-shadow .15s;padding:12px 18px}
    .btn:active{transform:scale(.98)}
    .btn:disabled{opacity:.6;cursor:wait}
    .btn-primary{background:#614ae1;color:#fff;box-shadow:0 4px 14px rgba(97,74,225,.32)}
    .btn-primary:hover{background:#4f3bd0;box-shadow:0 6px 18px rgba(97,74,225,.42)}
    .btn-ghost{background:rgba(255,255,255,.1);color:#e2e5f3;border:1px solid rgba(255,255,255,.14)}
    .btn-ghost:hover{background:rgba(255,255,255,.18);color:#fff}
    .btn-light{background:#f3f4fa;color:#232746;border:1px solid #e1e3ef}
    .btn-light:hover{background:#e7e9f5}
    .field{width:100%;appearance:none;border:1px solid #d9dce9;border-radius:11px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%235b617a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center;padding:11px 36px 11px 13px;font:500 14px/1.3 inherit;color:#1b1f3b;cursor:pointer;outline:none;transition:border-color .15s,box-shadow .15s}
    .field:focus-visible{border-color:#614ae1;box-shadow:0 0 0 3px rgba(97,74,225,.16)}
    dialog{padding:0;margin:0;border:0;background:transparent;max-width:none;max-height:none}
    dialog.lock{position:fixed;inset:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 0%,rgba(97,74,225,.22),transparent 52%),rgba(15,18,38,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:2147483647}
    dialog.lock:not([open]){display:none}
    dialog.sub{margin:auto;border-radius:20px;background:#fff;box-shadow:0 28px 80px rgba(10,12,30,.38);border:1px solid #eceef6;width:min(390px,92vw);padding:28px 24px;text-align:center;color:#1e223e}
    dialog.sub::backdrop{background:rgba(15,18,38,.58);backdrop-filter:blur(4px)}
    .card{width:min(440px,100%);background:#fff;color:#1d213d;border-radius:22px;padding:30px 26px 24px;box-shadow:0 32px 84px rgba(8,10,28,.45);border:1px solid rgba(255,255,255,.14);text-align:center;animation:pop .22s ease-out}
    @keyframes pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
    .icon{width:52px;height:52px;border-radius:16px;margin:0 auto 16px;display:flex;align-items:center;justify-content:center}
    .icon-exp{background:#ffecec;color:#c9373f}
    .icon-sus{background:#efeaff;color:#5b43dc}
    .icon-warn{background:#fff4df;color:#b26808}
    .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;font:700 11px/1 inherit;text-transform:uppercase;letter-spacing:.07em;margin-bottom:12px}
    .badge-exp{background:#ffecec;color:#b42d35}
    .badge-sus{background:#efeaff;color:#523ac7}
    .badge-warn{background:rgba(255,204,102,.18);color:#ffcf6d}
    .title{margin:0 0 8px;font:700 21px/1.3 inherit;letter-spacing:-.02em;color:#141834;white-space:pre-line;overflow-wrap:anywhere}
    .sub-text{margin:0 0 18px;font:400 14px/1.55 inherit;color:#5d6480}
    .meta{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#f6f7fc;border:1px solid #eceef6;border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#5c637e}
    .meta strong{color:#1b1f3b;font-weight:650}
    .field-label{display:block;text-align:left;font:600 12px/1.3 inherit;color:#4f5672;margin:0 0 6px}
    .status{min-height:18px;margin:10px 0 2px;font:500 13px/1.4 inherit;color:#b42d35}
    .w-full{width:100%}
    .contacts{display:flex;flex-direction:column;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid #eceef6;text-align:left}
    .contacts-title{font:700 11px/1 inherit;text-transform:uppercase;letter-spacing:.08em;color:#767d99;margin:0 0 2px}
    .contact-link{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:10px;background:#f6f7fc;border:1px solid #eaecf5;color:#1f2442;text-decoration:none;font:500 13px/1.3 inherit;overflow-wrap:anywhere;transition:border-color .15s,background .15s}
    .contact-link:hover{background:#efecff;border-color:#c9bfff;color:#4c36c6}
    .contact-link svg{flex-shrink:0;color:#614ae1}
    .banner{position:fixed;left:16px;right:16px;bottom:16px;margin:0 auto;max-width:960px;z-index:2147483647;background:#171931;color:#fff;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:14px 16px;box-shadow:0 20px 50px rgba(8,10,28,.42);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px;animation:pop .2s ease-out}
    .banner-info{display:flex;flex-direction:column;gap:4px;min-width:200px;flex:1}
    .banner-msg{font:600 14px/1.4 inherit;color:#fff}
    .banner-contacts{display:flex;flex-wrap:wrap;gap:6px 14px;font:500 12px/1.3 inherit;color:#c7cde6}
    .banner-contacts a{display:inline-flex;align-items:center;gap:5px;color:#b8acff;text-decoration:none}
    .banner-contacts a:hover{color:#fff;text-decoration:underline}
    .banner-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    .banner .field{width:auto;min-width:170px;padding:9px 32px 9px 11px;font-size:13px;border-color:rgba(255,255,255,.16);background-color:#fff}
    .banner .btn{padding:10px 14px;font-size:13px}
    .banner .status{margin:0;color:#ffb4b4;font-size:12px;width:100%;min-height:0}
    .fab-wrap{position:fixed;right:18px;bottom:18px;z-index:2147483646;display:flex;flex-direction:column;align-items:flex-end;gap:10px}
    .fab-card{width:min(280px,calc(100vw - 36px));background:#fff;border:1px solid #e6e8f2;border-radius:18px;padding:14px 14px 12px;box-shadow:0 16px 42px rgba(15,18,40,.18);color:#1d213d;animation:pop .18s ease-out}
    .fab-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
    .fab-title{display:inline-flex;align-items:center;gap:8px;font:700 13px/1 inherit;color:#171a36}
    .dot{width:8px;height:8px;border-radius:50%;background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.18)}
    .close-btn{border:0;background:#f3f4fa;color:#5b627d;width:26px;height:26px;border-radius:8px;font:600 16px/1 inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background .15s}
    .close-btn:hover{background:#e6e8f4;color:#1a1e38}
    .fab-card .contacts{margin:0;padding:0;border:0}
    .fab-pill{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;background:#171931;color:#fff;padding:10px 16px;font:600 13px/1 inherit;cursor:pointer;box-shadow:0 10px 26px rgba(15,18,40,.28);transition:transform .12s,background .15s}
    .fab-pill:hover{background:#26294d;transform:translateY(-1px)}
    @media(max-width:520px){.banner{left:10px;right:10px;bottom:10px;padding:14px}.banner-actions{width:100%}.banner .field{flex:1;min-width:0}.card{padding:26px 20px 20px}}
  `

  const ICONS = {
    lock: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    pause: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/></svg>',
    card: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>',
    mail: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    phone: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.77.63 2.6a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.83.3 1.7.51 2.6.63A2 2 0 0 1 22 16.92z"/></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  }

  function cache(value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(id))
      localStorage.setItem(id, JSON.stringify(value))
    } catch { /* Storage may be disabled. */ }
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }

  function iconBox(cls, svg) {
    const node = el('div', 'icon ' + cls)
    node.innerHTML = svg
    return node
  }

  function contactLink(href, svg, text, cls) {
    const a = el('a', cls)
    a.href = href
    const ic = document.createElement('span')
    ic.style.display = 'inline-flex'
    ic.innerHTML = svg
    const span = el('span', '', text)
    a.append(ic, span)
    return a
  }

  function createShadow() {
    const host = document.createElement('div')
    box = host
    const root = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = CSS
    root.append(style)
    document.body.append(host)
    return root
  }

  async function request(path, body) {
    const response = await fetch(api + path, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(body ? 20000 : 6000),
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify({ ...body, key, domain })
    })
    if (!response.ok) throw response
    return response.json()
  }

  function checkout() {
    if (window.Razorpay) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = 'https://checkout.razorpay.com/v1/checkout.js'
      const fail = () => reject(Object.assign(new Error('Could not load Razorpay Checkout. Check your internet connection or ad blocker.'), { kind: 'checkout' }))
      const t = setTimeout(fail, 15000)
      tag.onload = () => { clearTimeout(t); resolve() }
      tag.onerror = () => { clearTimeout(t); tag.remove(); fail() }
      document.head.append(tag)
    })
  }

  async function check(force = false) {
    if (busy) return
    clearTimeout(timer)
    let plan = cache()
    try {
      if (force || !(plan?.until > Date.now() && plan.until <= Date.now() + day / 4)) {
        plan = await request('license/check?' + query)
        const expiry = Date.parse(plan.expiryDate)
        const now = Date.now()
        const next = plan.status === 'active'
          ? expiry - (plan.daysLeft > 7 ? 7 * day : 0)
          : plan.status === 'grace' ? Date.parse(plan.graceEndsAt) : now
        plan.until = Math.min(now + day / 4, next)
        cache(plan)
      }
      if (!events && window.EventSource) {
        events = new EventSource(api + 'license/events?' + query)
      }
      if (events) events.onmessage = e => {
        if (e.data !== String(plan.version)) check(true)
      }
      box?.remove()
      const { status, daysLeft, expiryDate, supportEmail, supportPhone } = plan
      const hasContact = Boolean(supportEmail || supportPhone)
      const locked = status === 'expired' || status === 'suspended'
      const needsRenewal = locked || status === 'grace' || daysLeft <= 7
      timer = setTimeout(() => check(true), locked ? 60000 : Math.max(1000, plan.until - Date.now()))

      function renderContacts(parent, heading) {
        if (!hasContact) return
        const wrap = el('div', 'contacts')
        if (heading) wrap.append(el('p', 'contacts-title', heading))
        if (supportEmail) wrap.append(contactLink('mailto:' + supportEmail, ICONS.mail, supportEmail, 'contact-link'))
        if (supportPhone) wrap.append(contactLink('tel:' + supportPhone, ICONS.phone, supportPhone, 'contact-link'))
        parent.append(wrap)
      }

      if (!needsRenewal || (!locked && dismissed)) {
        if (!hasContact) return
        const root = createShadow()
        const wrap = el('div', 'fab-wrap')
        const card = el('div', 'fab-card')
        const head = el('div', 'fab-head')
        const title = el('span', 'fab-title')
        title.append(el('span', 'dot'), document.createTextNode('Contact support'))
        const closeBtn = el('button', 'close-btn')
        closeBtn.innerHTML = ICONS.close
        closeBtn.setAttribute('aria-label', 'Close support')
        head.append(title, closeBtn)
        card.append(head)
        renderContacts(card)
        const pill = el('button', 'fab-pill')
        pill.append(el('span', 'dot'), document.createTextNode('Support'))
        pill.style.display = 'none'
        closeBtn.onclick = () => { card.style.display = 'none'; pill.style.display = 'inline-flex' }
        pill.onclick = () => { card.style.display = 'block'; pill.style.display = 'none' }
        wrap.append(card, pill)
        root.append(wrap)
        return
      }

      const root = createShadow()
      const panel = document.createElement(locked ? 'dialog' : 'section')
      panel.className = locked ? 'lock' : 'banner'
      panel.setAttribute('closedby', 'none')
      panel.addEventListener('cancel', e => e.preventDefault())
      panel.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault() })
      root.append(panel)

      const suspended = status === 'suspended'
      const dateStr = new Date(expiryDate).toLocaleDateString('en-GB', { dateStyle: 'medium' })

      const select = el('select', 'field')
      select.setAttribute('aria-label', 'Renewal plan')
      for (const [name, price] of Object.entries(plan.prices || {})) {
        select.add(new Option(name + ' - INR ' + (price / 100).toLocaleString('en-IN'), name))
      }
      if (plan.prices?.[plan.plan]) select.value = plan.plan

      const message = el('div', 'status')
      message.setAttribute('role', 'status')

      const pay = el('button', 'btn btn-primary' + (locked ? ' w-full' : ''), 'Renew Now')
      pay.onclick = async () => {
        busy = select.disabled = pay.disabled = true
        clearTimeout(timer)
        message.textContent = 'Opening checkout...'
        function reset(text = '') {
          busy = select.disabled = pay.disabled = false
          message.textContent = text
          if (locked && !panel.open) panel.showModal()
          timer = setTimeout(() => check(true), 60000)
        }
        try {
          const order = await request('license/create-order', { plan: select.value })
          if (order.amount !== plan.prices[select.value]) {
            busy = false
            return check(true)
          }
          await checkout()
          const widget = new window.Razorpay({
            key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency,
            modal: { ondismiss: () => reset() },
            handler: async result => {
              cache(null)
              try {
                await request('payment/verify', result)
                location.reload()
              } catch {
                busy = false
                message.textContent = 'Confirmation pending. Please do not pay again.'
                if (locked && !panel.open) panel.showModal()
                timer = setTimeout(() => check(true), 10000)
              }
            }
          })
          if (typeof widget.on === 'function') {
            widget.on('payment.failed', res => {
              message.textContent = res?.error?.description || 'Payment failed. Please try again.'
            })
          }
          if (locked) panel.close()
          widget.open()
        } catch (error) {
          if (error?.status === 503) {
            reset()
            const details = el('dialog', 'sub')
            details.append(
              iconBox('icon-warn', ICONS.card),
              el('div', 'badge badge-exp', 'Payment unavailable'),
              el('h2', 'title', select.selectedOptions[0].text),
              el('p', 'sub-text', 'Online payments are not set up yet. No payment was taken. ' + (hasContact ? 'Please contact support to renew.' : 'Please contact your website provider to renew.'))
            )
            renderContacts(details, 'Need help?')
            const back = el('button', 'btn btn-light w-full', 'Back')
            back.style.marginTop = '16px'
            back.onclick = () => details.close()
            details.append(back)
            details.onclose = () => details.remove()
            root.append(details)
            details.showModal()
            return
          }
          if (error?.kind === 'checkout') return reset(error.message)
          if (error?.name === 'TimeoutError') return reset('Request timed out. Please try again.')
          if (error instanceof TypeError) return reset('Could not reach the payment server. Please check your connection and try again.')
          let text = 'Checkout unavailable. Please try again.'
          if (error?.json) {
            const body = await error.json().catch(() => null)
            if (body?.error) text = body.error
          }
          reset(text)
        }
      }

      if (locked) {
        const card = el('div', 'card')
        card.append(
          iconBox(suspended ? 'icon-sus' : 'icon-exp', suspended ? ICONS.pause : ICONS.lock),
          el('span', 'badge ' + (suspended ? 'badge-sus' : 'badge-exp'), suspended ? 'Suspended' : 'Expired'),
          el('h2', 'title', (plan.renewalMessage || (suspended ? 'Website license suspended' : 'Website license expired'))),
          el('p', 'sub-text', plan.renewalMessage ? 'Renew your license below to restore access.' : 'Please renew your license below to restore full access to this website.')
        )
        const meta = el('div', 'meta')
        const left = el('span', '', 'Expiry date')
        meta.append(left, el('strong', '', dateStr))
        card.append(meta, el('label', 'field-label', 'Renewal plan'), select, message, pay)
        renderContacts(card, 'Contact support')
        panel.append(card)
        panel.showModal()
      } else {
        const info = el('div', 'banner-info')
        const badge = el('span', 'badge badge-warn', status === 'grace' ? 'Grace period' : 'Expiring soon')
        badge.style.alignSelf = 'flex-start'
        badge.style.marginBottom = '2px'
        const msgText = status === 'grace'
          ? 'Maintenance expired. Grace period ends ' + new Date(plan.graceEndsAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })
          : 'Website license expires on ' + dateStr
        info.append(badge, el('div', 'banner-msg', msgText))
        if (hasContact) {
          const bc = el('div', 'banner-contacts')
          if (supportEmail) bc.append(contactLink('mailto:' + supportEmail, ICONS.mail, supportEmail))
          if (supportPhone) bc.append(contactLink('tel:' + supportPhone, ICONS.phone, supportPhone))
          info.append(bc)
        }
        const actions = el('div', 'banner-actions')
        const dismiss = el('button', 'btn btn-ghost', 'Dismiss')
        dismiss.onclick = () => { dismissed = true; box?.remove() }
        actions.append(select, pay, dismiss)
        panel.append(info, actions, message)
      }
    } catch {
      timer = setTimeout(() => check(true), 60000)
    }
  }
  if (document.body) check()
  else document.addEventListener('DOMContentLoaded', () => check())
})()
