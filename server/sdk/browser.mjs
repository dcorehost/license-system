import { chromium } from "playwright-core";
import { createApp } from "../app.js";
import { once } from "node:events";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const server = createApp({}).listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "https://licenses.test";
const local = "http://127.0.0.1:" + server.address().port;
const executablePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
let browser;
try {
  const source = await fetch(local + "/license-sdk.js");
  assert.equal(source.status, 200);
  const bundle = await source.text();
  assert.ok(Buffer.byteLength(bundle) < 18000);
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 375, height: 660 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.route(origin + "/license-sdk.js", (route) =>
    route.fulfill({ contentType: "application/javascript", body: bundle }),
  );
  let checks = 0,
    status = "active",
    daysLeft = 20,
    verified = false;
  await page.route("https://client.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body:
        '<script defer data-key="demo" src="' +
        origin +
        '/license-sdk.js"></script><button>Site</button>',
    }),
  );
  await page.route("https://checkout.razorpay.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.Razorpay=class{constructor(options){window.options=options}open(){window.opened=true}}",
    }),
  );
  let unavailable = true
  await page.route(origin + "/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = (json) =>
      route.fulfill({ json, headers: { "access-control-allow-origin": "*" } });
    if (url.pathname.endsWith("/events")) return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}})
    if (url.pathname.endsWith("/check")) {
      checks++;
      assert.equal(url.searchParams.get("domain"), "client.test");
      assert.equal(url.searchParams.get("key"), "demo");
      if (status === "offline") return route.abort();
      return reply({
        status,
        renewalMessage: status === 'suspended' ? 'Renew <here> today' : '',
        prices: {'6 months':250000,'1 year':499900}, plan:'1 year', daysLeft,
        expiryDate: new Date(Date.now() + daysLeft * 86400000),
        graceEndsAt: new Date(Date.now() + 86400000),
        supportEmail: "support@example.com",
        supportPhone: "+91 9876543210",
      });
    }
    if (unavailable) return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}})
    const data = req.postDataJSON();
    assert.equal(data.domain, "client.test");
    assert.equal(data.key, "demo");
    if (url.pathname.endsWith("/create-order"))
      return reply({
        keyId: "test",
        orderId: "order_1",
        amount: data.plan === '6 months' ? 250000 : 499900,
        currency: "INR",
      });
    assert.equal(data.razorpay_payment_id, "pay_1");
    verified = true;
    status = "active";
    daysLeft = 365;
    return reply({ status });
  });
  const reload = async () => {
    await page.reload({ waitUntil: "networkidle" });
  };
  await page.goto("https://client.test/", { waitUntil: "networkidle" });
  await reload();
  assert.equal(checks, 1);
  const dialog = page.locator("dialog");
  const renew = page.getByText("Renew Now");
  assert.equal(await renew.count(), 0);
  await page.locator('a[href="mailto:support@example.com"]').waitFor();
  await page.locator('a[href="tel:+91 9876543210"]').waitFor();
  await page.getByRole("button", { name: "Close support" }).click();
  await page.getByRole("button", { name: "Support", exact: true }).click();
  await page.locator('a[href="mailto:support@example.com"]').waitFor();
  daysLeft = 7;
  await page.evaluate(() => localStorage.clear());
  await reload();
  await page.getByText("Dismiss").click();
  assert.equal(await renew.count(), 0);
  status = "grace";
  daysLeft = -2;
  await page.evaluate(() => localStorage.clear());
  await reload();
  await page.getByText(/Maintenance expired\. Grace period/).waitFor();
  status = "suspended";
  await page.evaluate(() => localStorage.clear());
  await reload();
  await page.getByText('Renew <here> today').waitFor()
  await dialog.waitFor();
  await page.locator('select').selectOption('6 months')
  await renew.click()
  await page.getByRole('heading',{name:'6 months - INR 2,500'}).waitFor()
  await page.getByText('Back').click()
  unavailable = false
  await renew.click()
  await page.waitForFunction(() => window.opened)
  assert.equal(await page.evaluate(() => window.options.amount), 250000)
  await page.evaluate(() => window.options.modal.ondismiss())
  await dialog.waitFor()
  status = "expired";
  await reload();
  await page.keyboard.press("Escape");
  await dialog.waitFor();
  await page.getByText(/support@example.com/).waitFor();
  await page.getByText(/\+91 9876543210/).waitFor();
  status = "offline";
  await reload();
  assert.equal(await dialog.count(), 0);
  status = "expired";
  await reload();
  await renew.click();
  await page.waitForFunction(() => window.opened);
  await page.evaluate(() => window.options.modal.ondismiss());
  await dialog.waitFor();
  await renew.click();
  await page.waitForFunction(
    () =>
      !document.querySelector("div").shadowRoot.querySelector("dialog").open,
  );
  const loaded = page.waitForEvent("load");
  await page.evaluate(() => {
    window.options.handler({ razorpay_payment_id: "pay_1" });
  });
  await loaded;
  await page.waitForLoadState("networkidle");
  assert.ok(verified);
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(errors, []);
  console.log("SDK browser tests passed");
} finally {
  await browser?.close();
  server.close();
}
