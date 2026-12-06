# API Documentation

Base path is `/api`. Route declarations are in `backend/routes/`; controllers and service validation are authoritative. JSON success responses generally use `{ "success": true, ... }`; errors use `{ "success": false, "error": { "code", "message" } }`, with coupon validation errors optionally including `valid:false` and admin coupon field errors including `fields`.

## Public catalog

| Method and path | Auth | Request / response |
|---|---|---|
| `GET /products` | No | Accepts `category` (slug), `search`, `minPrice`, `maxPrice`, `sort` (`newest`, `oldest`, `price-asc`, `price-desc`, `name-asc`, `name-desc`, `featured`), `page`, and `limit`. Returns `{ success, items, pagination }`; products include public price, available stock, variants and category display values. |
| `GET /products/:id` | No | Returns `{ success, product }`; invalid/missing IDs produce structured catalog errors. |
| `GET /products/slug/:slug` | No | Returns `{ success, product }`. |
| `GET /categories` | No | Returns `{ success, categories }` for active storefront categories. |
| `GET /health` | No | Health response used by local E2E setup. |

## Guest checkout and orders

| Method and path | Auth | Request / response and validation |
|---|---|---|
| `POST /checkout/authorize` | No; trusted-origin and rate-limit middleware | `{ fullName, mobileNumber, email?, deliveryAddress:{ address, locality, city, district, state, pinCode } }`. Returns `checkoutAuthorization` and expiry. Validates Indian mobile/PIN/address and rejects unsupported fields. No OTP or Customer creation. |
| `POST /checkout/coupons/validate` | Checkout authorization; trusted-origin and rate limit | `{ checkoutAuthorization, code, items:[{ productId, quantity, variantSku?, size?, colour? }] }`. Server reloads products, validates authorization/coupon, computes eligible subtotal, discount, shipping/tax and payable totals. Success includes `{ valid, couponCode, subtotal, discountAmount, shippingCharge, taxAmount, payableAmount, currency, message }`. Preview does not reserve capacity. |
| `POST /orders` | Checkout authorization in body; trusted-origin and rate limit | `{ checkoutAuthorization, items:[{ productId, quantity, variantSku?, size?, colour? }], couponCode? }`. Server recalculates product lines/totals, transactionally reserves stock/coupon and creates/replays idempotent order. Returns `{ success, order }`; first create is 201, replay is 200. The order summary includes item snapshots, totals, payment/order state and optional coupon snapshot/reservation ID. Order access is issued using short-lived HttpOnly cookies. |
| `GET /orders/:orderNumber` | Short-lived order access token via `x-order-access-token` or order access cookie | Returns authorized order summary including `paymentOutcome` and `canPay`. Order number alone does not authorize access. Response is private/no-store. |

## Payment

| Method and path | Auth | Request / response and validation |
|---|---|---|
| `POST /payments/create` | Order access token or payment access cookie; trusted-origin and rate limit | `{ orderNumber, orderAccessToken? }`. Creates/reuses a Razorpay provider order for a payable order and returns provider order details/key ID. |
| `POST /payments/verify` | Order access token or payment access cookie; trusted-origin and rate limit | `{ orderNumber, orderAccessToken?, razorpay_order_id, razorpay_payment_id, razorpay_signature }`. Verifies the provider HMAC and server-side payment/order values; transitions payment/order/inventory/coupon transactionally. A pending capture may return 202. |
| `POST /payments/webhook` | Razorpay HMAC signature in `x-razorpay-signature`; event ID in `x-razorpay-event-id` | Raw JSON bytes are signature-verified. Supported events are `payment.captured` and `payment.failed`; unique event IDs and payment state make processing idempotent. |

## Admin authentication and management

`POST /admin/login` accepts `{ email, password }` and returns a signed admin token plus safe admin profile. Send `Authorization: Bearer <token>` for every other `/api/admin/*` endpoint. Tokens are HS256, issuer/audience scoped, and expire after eight hours. Inactive/missing admins are rejected. Admin provisioning is CLI-only.

| Method and path | Request / response |
|---|---|
| `GET /admin/products` | Accepts `page`, `limit`, `status` (`all`, `active`, `inactive`), `search`, `sort`; returns `{ success, items, pagination }`. |
| `POST /admin/products` | Product document fields include `sku`, `slug`, `name`, `description`, `price`, `category`, `images`, `sizes`, `colours`, `variants`, `stock` (non-variant products), `specifications`, optional badge/subcategory/old price and catalog flags/status. Returns `{ success, product }`. |
| `GET /admin/products/:id` | Product detail. |
| `PUT /admin/products/:id` | Product update using supported product fields; validates SKU/slug, price, variants and inventory shape. |
| `DELETE /admin/products/:id` | Deactivates product (does not hard-delete); returns updated product. |
| `PATCH /admin/products/:id/status` | `{ status: "active"|"inactive" }`. |
| `GET /admin/categories` | Accepts `page`, `limit`, `status` (`all`, `active`, `inactive`), `search`; returns `{ success, items, pagination }`. |
| `POST /admin/categories` | Category document `{ name, slug, description?, image?, status?, displayOrder? }`. |
| `PUT /admin/categories/:id` | Partial category update with supported category fields. |
| `DELETE /admin/categories/:id` | Hard-deletes only when it has no products; returns `{ success, message, category }`. |
| `PATCH /admin/categories/:id/status` | `{ status: "active"|"inactive" }`. |
| `GET /admin/orders` | Order list; accepted query keys are `page`, `limit`, `status`, `search`. |
| `GET /admin/orders/:id` | Order detail. |
| `PATCH /admin/orders/:id/status` | `{ status }`; transition is allowed only for eligible paid orders according to fulfilment transition rules. |
| `GET /admin/customers` | Paginated customer list, optional status/search; returns `{ success, items, pagination }`. |
| `GET /admin/customers/:id` | Customer detail (profile/address data). |
| `GET /admin/customers/:id/orders` | Accepts `page` and `limit`; returns paginated customer-linked orders. Guest orders do not become Customer records. |
| `GET /admin/coupons` | Accepts `page`, `limit`, `status` (`all`, `active`, `inactive`), `search`; returns `{ success, items, pagination }`. |
| `POST /admin/coupons` | Coupon fields: `code`, `description?`, `discountType`, `discountValue`, `applicableTo`, `applicableProducts`, `minimumOrderValue`, `maximumDiscountAmount?`, `startAt`, `expiresAt`, `totalUsageLimit?`, `perCustomerUsageLimit?`, `isActive?`. |
| `GET /admin/coupons/:id` | Coupon detail and usage counters. |
| `PATCH /admin/coupons/:id` | Partial coupon update; validates the complete resulting document and prevents unsafe allocated-capacity changes. |
| `PATCH /admin/coupons/:id/status` | Exactly `{ isActive: boolean }`; deactivation blocks new reservations. |
| `POST /admin/uploads/categories/image` | Authenticated multipart image upload; returns image metadata. |
| `POST /admin/uploads/products/main-image` | Authenticated multipart image upload. |
| `POST /admin/uploads/products/gallery-images` | Authenticated multipart gallery upload using the `images` field. |
| `DELETE /admin/uploads/assets` | Authenticated image asset cleanup under configured provider validation. |

## Validation and operational notes

- IDs are cast/validated by route services/models; invalid values return 400-class errors where handled.
- Duplicate unique identifiers return conflict responses where controllers map Mongo duplicate-key errors.
- Transaction-dependent order/payment operations return a transaction-support error if MongoDB is not configured as a replica set.
- Trusted-origin, rate-limit, no-store and cookie controls are part of these flows; do not bypass them in clients or tests.
- This document lists only routes observed in current `backend/routes/*` source. Confirm exact query fields and serialized subfields in the linked controller/service before building a new client contract.
