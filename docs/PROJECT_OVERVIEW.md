# Rose Mariya Collections — Project Overview

## Purpose

Rose Mariya Collections is a MERN storefront for browsing a fashion catalog, purchasing as a guest, paying through Razorpay, and administering catalog, orders, customers, and coupons.

## Technology stack

- **Frontend:** React 19, React Router 7, Vite 8, plain CSS, Playwright with Chromium.
- **Backend:** Node.js (ES modules), Express 5, Mongoose 9, bcryptjs, Razorpay Node SDK, Cloudinary SDK.
- **Database:** MongoDB. Order, inventory, coupon, and payment lifecycle operations use transactions and therefore require a replica set (the local test setup uses `rs0`).

## Main features

- Storefront home, catalog/category browsing, product detail and variant selection, and persistent browser cart.
- OTP-free guest checkout, server-issued checkout authorization, order creation and an order access cookie.
- Authoritative server-side order and coupon calculation; stock and coupon capacity reservation.
- Razorpay payment initialization, signature verification, webhook event deduplication, payment retries, and order reservation expiry/reaping.
- Admin login and protected product, category, order, customer, upload, and coupon management.
- Mocked and live Playwright suites; live tests require a dedicated local E2E database and admin account.

## Architecture

```mermaid
flowchart LR
  Browser[React storefront and admin] -->|JSON API, cookies, Bearer token| API[Express API]
  API --> Services[Domain services]
  Services --> Mongo[(MongoDB replica set)]
  Services --> Razorpay[Razorpay provider]
  Services --> Cloudinary[Cloudinary image storage]
  Browser -->|Hosted payment UI| Razorpay
```

The API is started from `backend/server.js`; it connects to MongoDB before accepting traffic and starts the order reservation reaper. Express mounts public catalog routes, checkout/order/payment routes, and the admin router. Admin authentication is applied once at `/api/admin` before management subrouters.

## Frontend/backend responsibilities

The frontend owns presentation, navigation, cart UX, form feedback, and calling APIs. It may show a coupon preview but does not determine authoritative prices, stock, coupon eligibility, discounts, tax, or payable amount. The backend reloads product and variant data, validates checkout authorization, performs order/coupon/stock operations transactionally, and verifies payment signatures. Admin APIs perform backend validation regardless of UI validation.

## Repository map

```text
backend/
  config/       environment, MongoDB, client origin, Cloudinary
  controllers/  HTTP request/response adapters
  middleware/   admin auth, trusted origin, rate limiting, uploads
  models/       Mongoose schemas
  routes/       Express route modules
  scripts/      CLI admin provisioning
  services/     catalog, checkout, order, payment, coupon, admin logic
  tests/        Node test runner unit and isolated MongoDB integration tests
frontend/
  src/components, context, hooks, layouts, pages, services
  e2e/          mocked and live Playwright specs and fixtures
  playwright.config.js
docs/           senior developer handover documentation
```

## Current feature status

Implemented: guest storefront and checkout, order creation, inventory reservations, coupon management/lifecycle, admin catalog and order tools, and Razorpay integration. Partially verified: live Razorpay provider-order initialization and retry reuse. Hosted payment capture/failure, a real provider webhook delivery, paid-order admin fulfilment journey, and device/accessibility certification still require further verification. See [TESTING_REPORT.md](./TESTING_REPORT.md) and [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md).
