# Local Setup Guide

## Prerequisites

- Node.js compatible with the installed Vite/ESLint dependencies and npm.
- MongoDB running locally as a single-node replica set named `rs0` for transaction-dependent features.
- Optional: Razorpay Test Mode account credentials for provider-order initialization, and Cloudinary credentials for image uploads.
- Chromium installed through Playwright only when running browser tests.

## MongoDB

Use a disposable local MongoDB replica set for development and a separate uniquely named database for every integration/E2E run. Transactions require replica-set support. The application example URI uses `mongodb://127.0.0.1:27017/rose_mariya_collections?replicaSet=rs0`; do not point tests at that application database. Consult `backend/MONGODB_LOCAL_REPLICA_SET.md` for the repository's Windows service procedure. Do not drop or reset an existing database as part of setup.

## Backend installation and startup

```powershell
Set-Location backend
npm.cmd ci
Copy-Item .env.example .env
```

Set local values in the untracked `backend/.env` (names below; never commit it), then:

```powershell
npm.cmd run dev
```

The API defaults to port `4000`. It does not listen until MongoDB connects and the reservation reaper starts.

## Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | API listen port (default 4000). |
| `MONGO_URI` | MongoDB URI; transaction workflows require a replica set. |
| `JWT_SECRET` | Strong random signing secret for admin tokens (minimum 32 bytes, with validation in code). |
| `CLIENT_ORIGIN` | Allowed browser origin for credentialed CORS and trusted-origin checks. |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NAME` | One-time CLI admin provisioning inputs. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay server credentials; use Test Mode locally. |
| `RAZORPAY_WEBHOOK_SECRET` | Secret used to verify raw webhook request bytes. |
| `SHIPPING_CHARGE_INR` | Server-side shipping charge in INR; if unset, checkout configuration behavior is controlled by pricing code. |
| `CHECKOUT_TAX_RATE_BPS` | Server-side tax rate in basis points (defaults to zero). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional server-side image storage integration. |
| `NODE_ENV` | Runtime mode; affects secure order-access cookie settings. |
| `VITE_API_BASE_URL` | Frontend API base URL exposed to Vite (default `http://localhost:4000/api`). |

Do not expose values in logs, source control, documentation, or test output. Frontend variables are browser-visible; never place secrets in `VITE_*` variables.

### Test-only variables

These are not production configuration. Set them only for dedicated local suites; the URI must be credential-free, local, replica set `rs0`, and target an isolated database. E2E databases must begin `rose_mariya_e2e_`; backend integration suites also enforce suite-specific test prefixes.

| Variable | Purpose |
|---|---|
| `CHECKOUT_TEST_MONGO_URI` | Local checkout/inventory integration test database; also accepted as the coupon reservation suite's fallback URI. |
| `COUPON_TEST_MONGO_URI` | Local coupon reservation integration test database input; suite derives a unique test database name. |
| `ORDER_COUPON_TEST_MONGO_URI` | Local order/coupon integration test database input; suite derives a unique test database name. |
| `PAYMENT_COUPON_TEST_MONGO_URI` | Local payment/coupon lifecycle integration test database input; suite derives a unique test database name. |
| `E2E_BASE_URL`, `E2E_API_BASE_URL` | Local Vite/API URLs for Playwright (defaults use ports 5174 and 4400). Remote hosts are rejected. |
| `E2E_MONGO_URI` | Isolated local replica-set database used by live Playwright fixtures. |
| `E2E_JWT_SECRET` | Test-only JWT secret passed to the local backend. |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | Dedicated admin provisioned only in the E2E database. |
| `E2E_SHIPPING_CHARGE_INR`, `E2E_CHECKOUT_TAX_RATE_BPS` | Test-only server pricing settings. |
| `E2E_RAZORPAY_KEY_ID`, `E2E_RAZORPAY_KEY_SECRET` | Optional Test Mode provider-order test credentials; configured key ID must begin `rzp_test_`. |
| `E2E_RAZORPAY_WEBHOOK_SECRET` | Optional webhook secret for an isolated E2E backend; the browser suite does not deliver real webhooks. |
| `E2E_CUSTOMER_ID` | Optional existing E2E-database Customer ID for admin customer detail journey. Schema does not prove the customer's identity verification. |
| `E2E_PAID_ORDER_ID` | Optional genuine paid test order ID for a persistent admin fulfilment status journey. Never fabricate payment success. |
| `E2E_TESTING` | Test-mode guard used by live fixture support. |

## Admin provisioning

There is no public admin-registration route. Set `JWT_SECRET`, `MONGO_URI`, and dedicated initial admin variables in the backend environment, then run:

```powershell
Set-Location backend
npm.cmd run admin:provision
```

The provisioner creates an initial account only if the normalized email does not already exist. Password rules and the non-reset behavior are documented in `backend/ADMIN_SETUP.md`. Remove initial admin inputs from the process environment when finished.

## Frontend installation and startup

```powershell
Set-Location frontend
npm.cmd ci
$env:VITE_API_BASE_URL = 'http://localhost:4000/api'
npm.cmd run dev
```

Vite's default port is 5173. For E2E, use the separately documented local frontend/backend ports and the isolated E2E environment described in `frontend/E2E_TESTING.md`.

## Local development checks

From `frontend/`:

```powershell
npm.cmd run lint
npm.cmd run build
```

From `backend/`:

```powershell
npm.cmd test
```

Before running database integration suites, read their URI guards and set only an isolated local `rs0` test database. See [TESTING_REPORT.md](./TESTING_REPORT.md).
