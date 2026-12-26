import { extendDate } from './services/plans.js'
import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { models } from './models/index.js'

const db = await mongoose.createConnection('mongodb://127.0.0.1:27017/admin_test_'+randomUUID()).asPromise()
let browser, server
try {
  const store = await models(db)
  const env = { ADMIN_EMAIL:'admin@example.com',ADMIN_PASSWORD:randomUUID(),JWT_SECRET:randomUUID() }
  server = createApp(store,env).listen(0,'127.0.0.1')
  await once(server,'listening')
  const executablePath = [process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(p=>p && existsSync(p))
  browser = await chromium.launch({ executablePath })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e=>errors.push(e))
  page.setDefaultTimeout(4500)
  await page.goto('http://127.0.0.1:'+server.address().port)
  const click = name => page.getByRole('button',{name,exact:true}).last().click()
  const fill = (name,value) => page.locator('[name="'+name+'"]').fill(value)
  await fill('email',env.ADMIN_EMAIL)
  await fill('password',env.ADMIN_PASSWORD)
  await click('Sign in')
  await click('Add client')
  await fill('name','Example')
  await fill('company','Example Pvt Ltd')
  await fill('taxId','27ABCDE1234F1Z5')
  await fill('email','client@example.org')
  await page.locator('select[name=country] option[value="India"]').waitFor({ state: 'attached' })
  await page.locator('select[name=country]').selectOption('India')
  assert.equal(await page.locator('select[name=countryCode]').inputValue(), '+91')
  await page.locator('select[name=city] option[value="Bengaluru"]').waitFor({ state: 'attached' })
  await page.locator('select[name=city]').selectOption('Bengaluru')
  await page.locator('select[name=state] option[value="Karnataka"]').waitFor({ state: 'attached' })
  assert.equal(await page.locator('select[name=state]').inputValue(), 'Karnataka')
  await fill('pincode','560001')
  await fill('phone','123456789')
  await fill('address1','123 MG Road')
  await fill('address2','Suite 4B')
  await click('Add client')
  await page.getByText('client@example.org').waitFor()
  await page.getByText('+91 123456789').waitFor()
  await page.getByText('Example Pvt Ltd · Tax ID: 27ABCDE1234F1Z5').waitFor()
  await page.getByText('123 MG Road, Suite 4B').waitFor()
  await page.getByText('Bengaluru, Karnataka, India - 560001').waitFor()
  await click('Licenses')
  await click('Add license')
  await page.locator('select[name=clientId]').selectOption({index:1})
  await fill('domain','example.org')
  const options = page.locator('select[name=plan] option')
  assert.deepEqual(await options.allTextContents(), ['6 months — ₹5,000','1 year — ₹50,000'])
  await click('Add license')
  await page.getByText('Install license').waitFor()
  assert.match(await page.locator('code').last().innerText(), /license-sdk.js" data-key="[a-f0-9]{48}"/)
  await click('Close')
  const row = await store.License.findOne()
  assert.equal(row.amount,5000000)
  assert.equal(row.sixMonthAmount,500000)
  await click('Edit')
  await page.locator('select[name=plan]').selectOption('6 months')
  await click('Save changes')
  await page.locator('td').filter({hasText:'6 months'}).waitFor()
  await click('Suspend')
  await click('Suspend license')
  await click('Resume')
  await click('Resume license')
  await page.locator('td .active').waitFor()
  await click('Extend')
  await page.locator('select[name=plan]').selectOption('6 months')
  await click('Extend license')
  await page.locator('dialog').waitFor({state:'detached'})
  assert.equal((await store.License.findOne()).expiryDate.toISOString(),extendDate(row.expiryDate,'6 months').toISOString())
  await store.Payment.create({licenseId:row._id,razorpayOrderId:'order_demo',amount:499999,plan:'1 year',status:'paid',paidAt:new Date()})
  await page.setViewportSize({width:375,height:740})
  await click('Payments')
  await click('Refresh')
  await page.getByText('order_demo').waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await click('Licenses')
  await click('Delete')
  await click('Delete license')
  await page.getByText('No licenses found.').waitFor()
  await click('Clients')
  await click('Delete')
  await click('Delete client')
  await page.getByText('No clients found.').waitFor()
  await click('Log out')
  await page.getByText('Welcome back').waitFor()
  assert.deepEqual(errors,[])
  console.log('Admin browser checks passed')
} finally {
  await browser?.close()
  server?.close()
  try { await db.dropDatabase() } finally { await db.close() }
}


