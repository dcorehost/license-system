export async function api(path, method = 'GET', body) {
  const token = sessionStorage.getItem('admin')
  const response = await fetch('/api/admin/' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (response.status === 204) return
  const data = await response.json().catch(() => null)
  if (response.status === 401 && path !== 'login') {
    sessionStorage.removeItem('admin')
    location.reload()
  }
  if (!response.ok || !data) throw Error(response.status === 429 ? 'Too many attempts. Try later.' :
    data?.error || 'Could not reach the admin API.')
  return data
}
   
export const money = value => (value / 100).toLocaleString('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0
})
export const date = value => new Date(value).toLocaleDateString('en-GB', {
  year: 'numeric', month: 'short', day: 'numeric'
})
export const soon = row => row.status === 'active' && Date.parse(row.expiryDate) <= Date.now() + 7 * 86400000
