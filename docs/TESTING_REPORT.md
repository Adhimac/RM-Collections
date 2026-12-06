# Testing Report

This document separates repository test coverage from verification actually performed. Reports inherited from earlier project stages are labeled historical; they are not a claim that those suites were rerun for this handover.

## Test organization

- **Backend unit/service tests:** `backend/tests/*.test.js`, run by Node's built-in test runner (`node --test`). Includes guest validation, order idempotency/access, payment retry/security, coupon rules, admin customer behavior and other service tests.
- **MongoDB integration tests:** `checkoutInventory.integration.test.js`, `couponReservation.integration.test.js`, `orderCoupon.integration.test.js`, `paymentCouponLifecycle.integration.test.js`. These exercise transactions against local replica-set databases. They require distinct `*_TEST_MONGO_URI` variables and have local-host/credential-free/replica-set/database-name guards. Coupon/order/payment suites derive unique test database names; inspect the specific suite before enabling it.
- **Mocked Playwright:** `frontend/e2e/checkout-mock.spec.js`, `storefront-smoke.spec.js`; route interception simulates API behavior and is not backend integration verification.
- **Live Playwright:** `storefront-live.spec.js`, `checkout-live.spec.js`, `admin-live.spec.js`, `payment-live.spec.js`; requires a dedicated local E2E database, dedicated admin credentials, running local backend/frontend, and optionally Razorpay Test Mode credentials.

## Previously reported results

| Stage / suite | Reported result | Qualification |
|---|---:|---|
| Backend suite after coupon update fix (Task 14) | 122 passed | Historical project report; not rerun as part of Task 16 below. |
| Admin live browser journeys (Task 15) | 5 passed, 1 skipped, 0 failed | Isolated E2E database. The paid-order fulfilment test skipped because there was no genuine paid test order. A synthetic Customer detail fixture was used; current schema has no verified identity marker. |
| Razorpay Test Mode browser setup (Task 15) | 1 passed | Provider-order initialization and duplicate retry reuse only. Hosted checkout was blocked; no payment capture. |
| Frontend lint during Task 15 | Passed | Historical report. |

## Task 16 verification

Task 16 requested frontend lint, production build, backend tests, and Playwright listing. Results will be recorded here after this handover run:

| Command | Result |
|---|---|
| `npm.cmd run lint` (`frontend/`) | Passed; ESLint exited 0. |
| `npm.cmd run build` (`frontend/`) | Passed; Vite built 2,201 modules. |
| `npm.cmd test` (`backend/`) | Passed: 86 tests, 0 failures. Four MongoDB integration suites were skipped at suite level because their dedicated URI variables were unset. |
| `npm.cmd run test:e2e:list` (`frontend/`) | Passed; listed 18 tests in 6 files. Listing does not execute browser journeys. |

The URI safety check confirmed `CHECKOUT_TEST_MONGO_URI`, `COUPON_TEST_MONGO_URI`, `ORDER_COUPON_TEST_MONGO_URI`, and `PAYMENT_COUPON_TEST_MONGO_URI` were unset before the backend run. No database-backed tests ran during Task 16 and no database was touched. A skipped suite is not a pass.

## Not yet verified end-to-end

- Razorpay hosted payment success/failure, payment retry after a real provider failure, and a real webhook delivery.
- Paid-order admin fulfilment change with a legitimate paid test fixture.
- Accessibility certification or physical-device/browser matrix. Playwright's mobile viewport assertions are layout checks only.
