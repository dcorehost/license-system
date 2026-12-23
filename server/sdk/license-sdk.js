(() => {
  const script = document.currentScript
  const key = script?.dataset.key
  const domain = location.hostname
  if (!key || !domain || !script.src || window.__maintenanceSDK) return
  window.__maintenanceSDK = true
  const api = new URL(script.src).origin + '/api/'
  const id = 'maintenance:v2:' + domain + ':' + key
  const day = 86400000
  let box, timer, busy, dismissed, events
  const query = new URLSearchParams({ key, domain })

  function cache(value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(id))
      localStorage.setItem(id, JSON.stringify(value))
    } catch { /* Storage may be disabled. */ }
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
    if (window.Razorpay) return
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = 'https://checkout.razorpay.com/v1/checkout.js'
      tag.onload = resolve
      tag.onerror = reject
      document.head.append(tag)
      setTimeout(reject, 15000)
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
      const { status, daysLeft, expiryDate, supportEmail } = plan
      const locked = status === 'expired' || status === 'suspended'
      timer = setTimeout(() => check(true), locked ? 60000 : Math.max(1000, plan.until - Date.now()))
      if (!locked && (dismissed || !(status === 'grace' || daysLeft <= 7))) return

      const host = document.createElement('div')
      box = host
      const root = host.attachShadow({ mode: 'open' })
      document.body.append(host)
      const panel = document.createElement(locked ? 'dialog' : 'section')
      root.append(panel)
      panel.style.cssText = 'position:fixed;inset:auto 0 0;z-index:2147483647;background:#102737;color:white;text-align:center;font:16px/1.6 system-ui;padding:16px;border:0;box-sizing:border-box'
      if (locked) panel.style.cssText += ';inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;align-content:center'
      panel.setAttribute('closedby', 'none')
      panel.addEventListener('cancel', e => e.preventDefault())
      panel.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault() })
      let container = panel
      function add(tag, text) {
        const el = document.createElement(tag)
        el.textContent = text
        container.append(el)
        return el
      }
      function button(label, action) {
        const el = add('button', label)
        el.style.cssText = 'padding:12px 20px;border:0;border-radius:8px;background:#76eed1;color:#102737;font:bold 15px system-ui;cursor:pointer;margin:8px'
        el.onclick = action
        return el
      }
      const suspended = status === 'suspended'
      const date = new Date(expiryDate).toLocaleDateString('en-GB',{dateStyle:'medium'})
      const heading = add(locked ? 'h2' : 'span', locked && plan.renewalMessage || (suspended ? 'Your website license is suspended. Please renew to continue.' : locked
        ? 'Your website license has expired. Please renew to continue.'
        : status === 'grace' ? 'Maintenance expired. Grace period ends ' + new Date(plan.graceEndsAt).toLocaleDateString()
        : 'Website license expires on ' + date))
      if (locked) {
        heading.style.cssText = 'white-space:pre-line;overflow-wrap:anywhere'
        add('p', 'Expiry date: ' + date)
        panel.showModal()
      } else button('Dismiss', () => { dismissed = true; host.remove() })
      if (supportEmail) add('span', ' Contact: ' + supportEmail + ' ')
      const select = add('select', '')
      select.setAttribute('aria-label', 'Renewal plan')
      select.style.cssText = 'margin:12px;padding:12px;border-radius:8px;background:white;color:#102737;font:16px system-ui'
      for (const [name, price] of Object.entries(plan.prices || {})) {
        const option = new Option(name + ' - INR ' + (price / 100).toLocaleString('en-IN'), name)
        select.add(option)
      }
      if (plan.prices?.[plan.plan]) select.value = plan.plan
      const message = add('div', '')
      message.setAttribute('role', 'status')
      const pay = button('Renew Now', async () => {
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
          if (locked) panel.close()
          widget.open()
        } catch (error) {
          if (error?.status === 503) {
            reset()
            const details = document.createElement('dialog')
            root.append(details)
            details.style.cssText = 'width:min(360px,76vw);padding:26px;border:0;border-radius:18px;text-align:center;color:#102737;background:white;font:16px/1.5 system-ui;box-shadow:0 18px 70px #0004'
            container = details
            add('strong', 'Maintenance renewal')
            add('h2', select.selectedOptions[0].text)
            add('p', 'Online payments are not set up yet. No payment was taken.')
            add('p', 'Please contact ' + (supportEmail || 'your website provider') + ' to renew.')
            button('Back', () => details.close())
            details.onclose = () => details.remove()
            details.showModal()
            return
          }
          if (error?.status === 409 || error instanceof TypeError || error.name === 'TimeoutError') {
            busy = false
            return check(true)
          }
          reset('Checkout unavailable. Please try again.')
        }
      })
    } catch {
      timer = setTimeout(() => check(true), 60000)
    }
  }
  if (document.body) check()
  else document.addEventListener('DOMContentLoaded', () => check())
})()


