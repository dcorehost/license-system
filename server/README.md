# License API — Stage 1

Use Node 24 and a running local MongoDB. From server/ in PowerShell run

    npm.cmd ci
    Copy-Item .env.example .env
    node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"

Copy the generated random value to JWT_SECRET. Set ADMIN_EMAIL and a long unique ADMIN_PASSWORD (minimum 12 characters in production, 8 for loopback development). Set SUPPORT_EMAIL for the popup. Keep .env private. Set MONGODB_URI for deployment. Configure GRACE_DAYS (default 7, zero disables grace). Restart when configuration changes.

    npm.cmd test
    npm.cmd start

Tests use a disposable database on local MongoDB, a temporary HTTP server and simulated Razorpay responses. No actual provider calls. The example configuration uses port 3100. Use HTTPS in production. Rate limits are per IP and in memory for one server. Configure Express trust proxy for your actual proxy topology before deploying behind a proxy.

## Files

- index.js connects MongoDB. app.js mounts Express and error handling.
- models/index.js defines Client, License and Payment schemas and indexes.
- routes/ and controllers/ contain public and admin HTTP handlers.
- middleware/auth.js validates owner login and one-hour Bearer JWTs.
- services/ contains Razorpay, settlement and license status logic.

## Create a test license

Run these commands from another PowerShell window with your admin credentials.

    $api = 'http://127.0.0.1:3100/api'
    $cred = Get-Credential -Message 'Enter ADMIN_EMAIL and ADMIN_PASSWORD'
    $login = @{email=$cred.UserName; password=$cred.GetNetworkCredential().Password} | ConvertTo-Json
    $token = (Invoke-RestMethod "$api/admin/login" -Method Post -ContentType application/json -Body $login).token
    $h = @{Authorization="Bearer $token"}
    $client = Invoke-RestMethod "$api/admin/clients" -Method Post -Headers $h -ContentType application/json -Body (@{name='Test';email='test@example.com';phone='1234567890'} | ConvertTo-Json)
    $plan = @{clientId=$client._id;domain='localhost';plan='1 year';amount=499900;sixMonthAmount=250000;startDate=(Get-Date).AddDays(-400).ToUniversalTime().ToString('o')}
    $license = Invoke-RestMethod "$api/admin/licenses" -Method Post -Headers $h -ContentType application/json -Body ($plan | ConvertTo-Json)
    Invoke-RestMethod "$api/license/check?key=$($license.licenseKey)&domain=localhost"

Amounts are INR paise. 499900 means ₹4,999. Use exact lowercase hostnames without scheme, path or port. Browser Origin must match when present. A public SDK key and domain check cannot authenticate a non-browser caller. License status is calculated at read time. Expiry is an exact instant, followed by grace. A newly captured renewal lifts suspension and adds the plan term to the later of the current expiry or payment processing time.

## Admin API

POST /api/admin/login accepts email and password. Send Authorization Bearer token for all other admin calls. Under /api/admin use

- GET or POST /clients and /licenses to list or create.
- GET, PATCH or DELETE /clients/:id and /licenses/:id for individual records.
- POST /licenses/:id/extend with {"plan":"6 months"} or {"plan":"1 year"}. Extends by calendar months from the later of current expiry or now.
- POST /licenses/:id/suspend with {"suspended":true} or false.
- GET /payments optionally filtered with ?licenseId=...

Clients with licenses cannot be deleted. Pending orders are reused. They block license deletion and changes to price, term, domain and client until settled. There is no automatic abandoned-order cleanup. Payment history survives license deletion.

## Razorpay test mode

1. Use a separate test database. In Razorpay test mode generate API keys and put them in RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Enable automatic capture.
2. Configure payment.captured for your public HTTPS endpoint /api/razorpay/webhook. Set the same independent webhook secret in the dashboard and RAZORPAY_WEBHOOK_SECRET. Restart the API.
3. Create the expired test license above. GET /api/license/check returns status, expiryDate, daysLeft, renewUrl and optional supportEmail. The renewal URL is a POST path relative to the API origin.
4. POST JSON {"key":"LICENSE_KEY","domain":"localhost","plan":"6 months"} to /api/license/create-order. Renewals open seven days before expiry. Use the returned keyId, orderId, amount and currency in Razorpay Standard Checkout as key, order_id, amount and currency. The SDK submits the selected plan. The backend sets the price.
5. After a test payment, POST the same key and domain plus razorpay_order_id, razorpay_payment_id and razorpay_signature from Checkout to /api/payment/verify. Only a matching captured payment extends the license. For a pending capture, recheck status after webhook delivery.
6. Verify active status and a single paid record in /api/admin/payments. Replay the webhook and confirm expiry is unchanged. Use separate live credentials, webhook and database for production.

See [Razorpay Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook testing](https://razorpay.com/docs/webhooks/validate-test/).

## Stage 2 — Embed the SDK

Start Express and serve the license API and /license-sdk.js on the same HTTPS origin.
Use a license issued for the exact client hostname. Set SUPPORT_EMAIL in the server environment.
Embed once per document. Only the public license key goes into data-key.

### Plain HTML

    <script defer src="https://licenses.example.com/license-sdk.js" data-key="YOUR_LICENSE_KEY"></script>

### Next.js App Router

Place this component once inside the body of app/layout.jsx.

    import Script from 'next/script'

    export function LicenseReminder() {
      return <Script src="https://licenses.example.com/license-sdk.js"
        data-key="YOUR_LICENSE_KEY" strategy="afterInteractive" />
    }

For a client-rendered React SPA use the HTML snippet in index.html.
Allow the SDK host in your script and connection policies, and allow Razorpay Checkout scripts, frames and network requests. Use a local client site with the same hostname registered in MongoDB for local testing.

### Verify behavior

1. Create an active license with more than seven days remaining. Confirm no prompt and a cached check on reload.
2. Change expiry to tomorrow, clear the maintenance entry from localStorage and reload. Dismiss the banner. Repeat with an expiry inside grace.
3. Set expiry earlier than the grace period, clear the cache and reload. Escape should leave the full-screen prompt open. Click Renew Now and cancel Checkout. The prompt should return.
4. With test credentials and webhook configured, complete Checkout. Check the verification request, reload, active status and one paid record.
5. Stop the license API and reload. The client page should remain accessible.

Active and grace checks are cached up to six hours, shortened at reminder, expiry and grace boundaries. Blocking states require a fresh response on every load and refresh every minute. Suspended sites can renew immediately. The SDK listens to /api/license/events for changes. Keep proxy buffering off for this stream. Live notifications use one server process. This client-side prompt can be removed by someone controlling the browser or site code.

Edit sdk/license-sdk.js and run npm.cmd run build:sdk to regenerate public/license-sdk.js. Run npm.cmd run test:sdk for the browser smoke test with simulated API and Checkout responses. Set CHROME_PATH if Chrome or Edge is outside the detected paths.

## Stage 3 — Owner dashboard

From the repository root, after setting server/.env as above, run

    npm.cmd --prefix client ci
    npm.cmd --prefix client run build
    npm.cmd --prefix server start

Open http://127.0.0.1:3100 and sign in with ADMIN_EMAIL and ADMIN_PASSWORD.
The dashboard and API share an origin. The token is stored in sessionStorage and expires after one hour. Sign out on shared devices.

1. Add a client with name, email and phone.
2. Under Licenses choose 6 months or 1 year and enter both INR prices. The initial expiry follows the start and selected plan. Renewals use calendar months in India time, capped at the last day of the target month. The API stores annual paise in amount and six-month paise in sixMonthAmount. Older licenses default to annual pricing at their existing amount, with six months at half (nearest paise, minimum INR 1). Review both before accepting payments. Switching plans replaces the pending order. Already issued orders retain their original price and term.
3. Copy the generated embed code. The SDK button reopens it later. The URL uses the dashboard origin, so copy from the deployed HTTPS host for production.
4. Use the calendar button to extend manually or pause to suspend. Resume restores the calculated status. Overview lists expired, grace and upcoming renewals.
5. Payments shows pending and paid orders. Total collected counts paid orders only. Data refreshes every minute or on Refresh.

For development run npm.cmd --prefix client run dev alongside the server on port 3100. Vite proxies API and SDK requests. Rebuild before testing the production dashboard.
Run node server/admin-browser.mjs after building for an isolated local MongoDB and headless browser test. It creates and drops a temporary database and uses a simulated payment record.

