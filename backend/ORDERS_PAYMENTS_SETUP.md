# Orders and Razorpay setup

## Required environment configuration

Set these values in the untracked backend `.env` file. Do not put Razorpay secrets in the frontend or commit them.

```dotenv
RAZORPAY_KEY_ID=<Razorpay test or live key ID>
RAZORPAY_KEY_SECRET=<matching server-side key secret>
RAZORPAY_WEBHOOK_SECRET=<secret configured for the Razorpay webhook endpoint>
SHIPPING_CHARGE_INR=<business-approved flat shipping charge>
CHECKOUT_TAX_RATE_BPS=0
```

The shipping amount is intentionally required and has no default. Orders are rejected until the business confirms the charge. `CHECKOUT_TAX_RATE_BPS` defaults to zero (tax is not calculated until an approved rate is configured) and accepts an integer from 0 to 10000. The configured tax rate is applied to merchandise subtotal; confirm the store's actual tax treatment with its finance/accounting owner before using it.

Configure a Razorpay webhook for `payment.captured` and `payment.failed`, pointing to `POST /api/payments/webhook`. Use the same webhook secret in `RAZORPAY_WEBHOOK_SECRET`. The route verifies the raw request bytes and event ID. Razorpay retries are idempotently recorded.

## MongoDB requirement

Order creation, stock reservations, payment settlement, and reservation release use MongoDB transactions. The MongoDB deployment must be a replica set (a single-node replica set is suitable for local development). A standalone MongoDB server cannot safely support this flow; the API returns a service error rather than making non-transactional stock changes.

For Windows local setup using the existing MongoDB service and data, follow [MONGODB_LOCAL_REPLICA_SET.md](./MONGODB_LOCAL_REPLICA_SET.md). Do not replace the database directory or initialize a different data path. After `rs0` is initialized and elected primary, update only `MONGO_URI` in the untracked backend `.env` to:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/rose_mariya_collections?replicaSet=rs0
```

`Product.stock` and each variant's `stock` are on-hand quantities. Their `reservedStock` values are held for pending payment orders. Payment capture atomically reduces both on-hand and reserved quantities. A verified failure or 15-minute order expiry releases only the reservation. An expiry reaper runs on backend startup and every 30 seconds. Payment captured after the reservation is already released is recorded as `refund_pending`; no refund is automatically initiated in this foundation.

## Payment status and order confirmation

The order API returns a server-derived `paymentOutcome` and `canPay` value. The outcome is one of:

- `awaiting_payment`: the order is ready for its first online payment attempt.
- `pending`: Razorpay has not yet returned a final payment state. The order is not confirmed; check the protected order status endpoint again.
- `confirmed`: payment was captured and inventory was committed. This is the only outcome the checkout presents as an order confirmation.
- `refund_pending`: payment was captured, but the order could not be fulfilled (for example, its stock reservation had expired). The order is not confirmed and requires refund handling. No automatic refund is attempted.
- `failed`: the server recorded a failed payment; that order is no longer payable.
- `non_payable`: the order was cancelled, its reservation expired, or it is otherwise not payable.

After Razorpay success, failure, or dismissal, the confirmation page reads `GET /api/orders/:orderNumber` using the short-lived HttpOnly order cookie (or `X-Order-Access-Token` for existing clients). The endpoint is not cacheable. Pending status can be checked again from the confirmation page; a browser callback or valid signature alone never confirms an order. The verify endpoint continues to validate the signature and fetch the payment state directly from Razorpay. A late captured payment can therefore be reported as `refund_pending` rather than as a fulfillment confirmation.

## Guest checkout

Checkout is guest-only: no account, registration, password, OTP, or cash on delivery is used. The frontend collects the guest's name, mobile number, optional email, and delivery address. Mobile numbers and email addresses are customer-provided and unverified; checkout never searches for or updates a Customer record by those values.

`POST /api/checkout/authorize` validates and normalizes those details, then creates a guest `CheckoutSession` containing their contact and address snapshots. It returns a cryptographically random 256-bit `checkoutAuthorization` token; MongoDB stores only its SHA-256 hash. The session expires after 30 minutes and can create one order. Authorization and order creation are rate-limited per client IP in each backend process.

Send the token only in the JSON body for `POST /api/orders`. After that order is created, the server sets short-lived `HttpOnly` cookies for order reads and payment actions. Cookies use order-specific names, are limited to `/api/orders` and `/api/payments` respectively, and expire with the existing checkout authorization. They allow the confirmation page to recover status after refresh without putting tokens in URLs, browser storage, API responses, or frontend code. Order reads can also continue to use `X-Order-Access-Token` for existing clients. The same capability authorizes only the order created from its immutable guest snapshots; no Customer record is created or changed. Legacy sessions and historical orders linked to Customer records remain supported.

The API CORS policy allows credentials only from the configured `CLIENT_ORIGIN`. Browser API requests include credentials so the HttpOnly recovery cookies can be stored and sent. Production cookies use `Secure` and `SameSite=None` for separate frontend/backend origins; local development uses `SameSite=Lax`. In production, serve the API over HTTPS and set `NODE_ENV=production`. Browsers that block third-party cookies may prevent refresh recovery when the frontend and API are on unrelated sites; deploy them on the same site where possible. Each order has its own cookie name and order-number-specific validation, so opening more than one order in different tabs does not authorize one order with another order's cookie.

The dedicated frontend route `/order-confirmation/:orderNumber` reads its order only through the protected order API; the order number alone does not grant access. It displays customer, delivery, product, amount, and status data from the server response. The status-check action re-reads the order with a non-cacheable response. Cart contents are cleared only after the API reports `confirmed`; Buy Now preserves the existing cart. The order endpoint accepts product IDs, quantities, and selected variant information only. The server revalidates product prices, availability, and stock, calculates totals, and reserves inventory in MongoDB transactions. The order keeps a name, unverified mobile number, optional email, and delivery-address snapshot. Razorpay remains the only payment method; payment creation, signature validation, server-side payment status checks, webhook signature validation, and event deduplication remain server-side.

The rate limiter is process-local. Deployments with multiple backend instances should use a shared rate-limit store to apply one limit across the fleet. Since guest contact details are not verified, this flow cannot prove ownership of the submitted phone number or email; they are used only as order contact details and never grant access to an existing customer profile.

## Sandbox status

The SDK is the official Razorpay Node.js SDK. Real payment creation/verification requires merchant sandbox credentials and a configured webhook. Without them, payment creation and webhook verification fail closed with configuration errors. The automated local tests do not claim a real Razorpay sandbox payment.
