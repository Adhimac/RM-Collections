# End-to-end browser tests

The suite uses Playwright with Chromium. It has two modes:

- Mocked browser journeys run without a backend or database and exercise navigation, product selection, cart persistence, mobile layout, guest form validation, coupon UI, and order retry UI.
- Live journeys use a separate local backend on port 4400 and Vite on port 5174. They require a local MongoDB `rs0` database, a dedicated admin account, and a test-only JWT secret. Test records are created with unique E2E names and intentionally left in that isolated database. The suite never drops or resets a database.

## Safety requirements for live mode

Set `E2E_MONGO_URI` to a credential-free local URI with a unique database name beginning `rose_mariya_e2e_`, for example `rose_mariya_e2e_local_20261206`. The Playwright config rejects remote MongoDB hosts, database names without that prefix, embedded credentials, and any attempt to target `rose_mariya_collections`.

Use a disposable local replica set and a dedicated admin account created only in this database. Do not copy production data into it. Live fixture creation adds categories, products and coupons; checkout tests add guest orders and stock reservations. No records are deleted automatically.

Provision an admin in the isolated database (PowerShell, from `backend/`) with the same test-only values that will be supplied to Playwright:

```powershell
$env:MONGO_URI = $env:E2E_MONGO_URI
$env:JWT_SECRET = $env:E2E_JWT_SECRET
$env:INITIAL_ADMIN_EMAIL = $env:E2E_ADMIN_EMAIL
$env:INITIAL_ADMIN_PASSWORD = $env:E2E_ADMIN_PASSWORD
npm.cmd run admin:provision
Remove-Item Env:INITIAL_ADMIN_EMAIL, Env:INITIAL_ADMIN_PASSWORD
```

The backend must be started with `MONGO_URI` set from `E2E_MONGO_URI`, an E2E-only JWT secret, zero-by-default shipping/tax test values, and Razorpay credentials passed only from the `E2E_RAZORPAY_*` variables. A configured Razorpay key ID must begin with `rzp_test_`. Missing Razorpay test credentials disables only the provider payment test; it does not substitute mock signatures or bypass backend verification. The Playwright config verifies local URLs and checks the live backend health endpoint but does not start or terminate the backend, avoiding hidden processes and preventing accidental connection to an already running application.

## Run

Start Vite in a separate terminal from `frontend/`:

```powershell
$env:VITE_API_BASE_URL = 'http://127.0.0.1:4400/api'
npm.cmd run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

For live backend tests, start the backend in a separate terminal from `backend/` after loading dedicated E2E variables:

```powershell
$env:MONGO_URI = $env:E2E_MONGO_URI
$env:JWT_SECRET = $env:E2E_JWT_SECRET
$env:PORT = '4400'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:5174'
$env:SHIPPING_CHARGE_INR = $env:E2E_SHIPPING_CHARGE_INR
$env:CHECKOUT_TAX_RATE_BPS = $env:E2E_CHECKOUT_TAX_RATE_BPS
$env:RAZORPAY_KEY_ID = $env:E2E_RAZORPAY_KEY_ID
$env:RAZORPAY_KEY_SECRET = $env:E2E_RAZORPAY_KEY_SECRET
$env:RAZORPAY_WEBHOOK_SECRET = $env:E2E_RAZORPAY_WEBHOOK_SECRET
npm.cmd start
```

Run from `frontend/`:

```powershell
npm.cmd run test:e2e:install
npm.cmd run test:e2e:list
npm.cmd run test:e2e
npm.cmd run test:e2e:headed
npm.cmd run test:e2e:report
```

Without live environment variables, live backend/admin/payment tests are reported as skipped with a reason; mocked browser journeys still run. `playwright-report/` and `test-results/` contain browser artifacts and should be treated as test output. Use a unique E2E database for each environment and review its contents before any manual cleanup.

## Razorpay hosted checkout

The automated payment check creates a Razorpay provider order and verifies the returned key is Test Mode. It blocks the hosted checkout script so it cannot reach a real payment surface. Hosted payment success/failure and retry completion are manual because Razorpay’s cross-origin iframe, test account prompts, and provider state are not stable browser fixtures. For a manual run, use only the dedicated `rzp_test_` credentials and official Razorpay Test Mode card/UPI details in the hosted dialog. Verify both successful and failed provider outcomes in the test dashboard, verify the application status through its server-backed order refresh, repeat status checks to confirm idempotency, and never use production credentials or real payment instruments.

## Known limits

- There is no automated test that completes a Razorpay hosted card/UPI payment or validates a provider webhook end-to-end; backend signature and lifecycle tests remain the automated coverage for those parts.
- Admin order status transitions that require a paid order and verified customer detail pages require suitable records in the isolated E2E database. The suite does not fabricate payment success or a verified customer.
- Optional `E2E_PAID_ORDER_ID` and `E2E_CUSTOMER_ID` tests operate only on records provided from the isolated E2E database. The paid-order status test persistently advances fulfilment status; use an order created solely for this purpose.
- Mobile checks cover Chromium viewports at 375px and 390px plus desktop width; they are layout checks, not device emulation or assistive technology certification.
