# Senior Developer Verification Checklist

Use a disposable local/staging environment with non-customer data. Do not run database cleanup or payment actions against production. Record evidence and build/version for each check.

## Installation and configuration

- [ ] Install backend and frontend dependencies from lockfiles.
- [ ] Configure secrets outside source control; confirm no `.env` value is committed or logged.
- [ ] Start local MongoDB replica set and verify `rs0` primary state.
- [ ] Confirm backend connects to the intended database before startup/reaper activity.
- [ ] Provision a dedicated admin via the CLI and verify password policy.
- [ ] Configure trusted frontend origin, shipping/tax values and optional media provider.
- [ ] Run backend unit tests, safe isolated integration tests, frontend lint/build and Playwright listing.

## Admin authentication and security

- [ ] Unauthenticated admin API requests return 401; inactive admins cannot authenticate.
- [ ] Verify admin password hashes are never serialized and token expiry/signature checks work.
- [ ] Verify product/category/order/customer/coupon/upload endpoints all pass through admin middleware.
- [ ] Verify trusted-origin and rate-limit controls on checkout/order/payment mutations.
- [ ] Check that secrets, payment tokens and guest contact data are absent from URLs, logs and browser local storage.

## Storefront, products, variants and cart

- [ ] Load home, navigation, category/listing, search/filter/pagination and product detail pages.
- [ ] Validate size/colour/variant choice and variant-specific price/stock display.
- [ ] Add/update/remove cart items and verify persistence after refresh.
- [ ] Check desktop, 375px and 390px viewport layouts for horizontal overflow and inaccessible controls.

## Guest checkout and order lifecycle

- [ ] Complete guest checkout without login, OTP, registration or Customer creation.
- [ ] Validate name/mobile/address/PIN errors and checkout authorization expiry/consumption.
- [ ] Confirm cart changes invalidate coupon preview and order submission sends only current items/coupon code.
- [ ] Confirm backend recalculates prices, variants, stock, coupon, shipping, tax and payable amount.
- [ ] Verify duplicate authorization/key replay returns the same order and changed requests are rejected.
- [ ] Verify guest order access requires the short-lived authorization/cookie and order number alone is insufficient.

## Coupons

- [ ] Create/edit storewide and selected-product coupons; test percentage/fixed values, cap, minimum, schedule, global limit and status.
- [ ] Confirm editing validates complete resulting coupon state and does not lower limits beneath reserved+redeemed capacity.
- [ ] Confirm preview is non-reserving, final order creation revalidates, and shipping is excluded from discount.
- [ ] Confirm reservation/counters update once across same-key retries, concurrency, expiry, capture and duplicate events.
- [ ] Verify per-customer limit only with an independently verified identity source; never use guest email/mobile.

## Inventory and payment

- [ ] Verify stock reservation is transactionally paired with order creation and prevents overselling at product/variant level.
- [ ] Verify successful payment capture commits stock and coupon redemption exactly once.
- [ ] Verify failed payment leaves an unexpired order payable and payment retry reuses order reservations.
- [ ] Verify order expiry releases stock/coupon capacity once and capture-versus-expiry races cannot double commit.
- [ ] In Razorpay Test Mode only, complete real test success and failure journeys; verify signed API response and resulting server order state.
- [ ] Exercise webhook signature rejection, accepted event handling and duplicate event IDs through safe test tooling/provider delivery.
- [ ] Confirm late capture uses `refund_pending`; confirm refund handling with product owner because no complete refund processor is present.

## Admin operations and handover

- [ ] Verify product/category create/edit/status behavior and image upload/cleanup boundaries.
- [ ] Verify admin order search/detail and only permitted paid-order fulfilment transitions.
- [ ] Verify customer list/detail semantics do not imply identity verification absent an explicit field/process.
- [ ] Verify coupon reserved and redeemed counts are labeled distinctly.
- [ ] Review `docs/API_DOCUMENTATION.md` against route/service source before external client integration.
- [ ] Record unresolved risks, exact test outputs, DB identity and manual payment/browser checks before approving release.
