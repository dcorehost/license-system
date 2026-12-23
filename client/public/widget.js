(() => {
  const script = document.currentScript
  if (!script.dataset.site) return
  const page = new URL('/', script.src)
  page.searchParams.set('site', script.dataset.site)
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-label','Maintenance renewal')
  dialog.style.cssText = 'max-width:min(380px,85vw);padding:0;border:none;border-radius:20px;box-shadow:0 20px 90px #15254144;margin:auto'
  const root = document.createElement('div')
  dialog.append(root)
  const shadow = root.attachShadow({mode:'open'})
  shadow.innerHTML = `<section style="background:white;color:#172b34;padding:30px;font:16px/1.5 system-ui">
    <strong style="color:#a64122;font-size:12px;letter-spacing:2px">MAINTENANCE</strong>
    <h2 style="line-height:1.2;margin:14px 0">Your website license has expired</h2>
    <p>Renew your maintenance plan to continue receiving support and updates.</p>
    <a target="_blank" rel="noopener" style="display:block;text-align:center;background:#096454;color:white;border-radius:10px;padding:13px;text-decoration:none;font-weight:600">Renew with Razorpay ↗</a>
    <button style="display:block;background:none;color:#435662;border:none;margin:14px auto 0;cursor:pointer;font:inherit">Remind me later</button>
  </section>`
  shadow.querySelector('a').href = page.href
  let dismissed = false
  shadow.querySelector('button').onclick = () => dialog.close()
  dialog.onclose = () => { dismissed = true }
  async function refresh() {
    if (dismissed || document.hidden) return
    try {
      const response = await fetch(page.origin + '/api/status' + page.search)
      if (!response.ok) return
      const plan = await response.json()
      if (plan.expired && !dialog.open) {
        document.body.append(dialog)
        dialog.showModal()
      } else if (!plan.expired && dialog.open) dialog.close()
    } catch { /* Leave the host site usable during service outages. */ }
  }
  if (document.body) refresh()
  else document.addEventListener('DOMContentLoaded', refresh)
  window.addEventListener('focus',refresh)
  setInterval(refresh, 60000)
})()
