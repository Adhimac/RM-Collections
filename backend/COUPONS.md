# Coupon reservation lifecycle foundation

Coupon values remain INR rupees, matching `Product.price` and order totals. Discount calculation converts to integer paise. Order creation, verified payment capture, and order expiry now connect coupon reservations to the existing order and stock transactions.

## Counters and states

`Coupon.reservedCount` counts open reservations and `Coupon.redeemedCount` counts completed, non-reversed redemptions. A limited coupon reserves only when `reservedCount + redeemedCount < totalUsageLimit`. A missing limit adds no capacity predicate. On redemption, one slot moves from reserved to redeemed; on release/expiry it leaves reserved capacity; on a full refund reversal it leaves redeemed capacity.

Each `CouponRedemption` is unique by `(coupon, checkoutSession)` and `(coupon, checkoutKey)`, and optionally unique by order. It stores the applied amount, coupon terms and revision, the common order-reservation expiry, and the verified customer reference where provided. Guest phone numbers and emails are never used as identity keys.

Allowed transitions are `reserved -> redeemed`, `reserved -> released`, `reserved -> expired`, and `redeemed -> refunded`. Each transition is conditional and idempotent for an already reached target state. Counter changes and state changes must run in the same caller-owned MongoDB transaction. Always propagate lifecycle errors so the transaction aborts; do not catch them and commit partial work.

## Operations and coordination

`reserveCouponUsage` requires a transaction session, coupon ID, stable checkout session, server-calculated applied discount, and expiry. Use the existing order’s `reservationExpiresAt` (currently 15 minutes) when later integrating. Retries with the same session/key reuse an identical open or redeemed record. A changed payload or a released/expired/refunded record is rejected. Payment attempts must not create separate reservations.

`attachCouponReservationToOrder` links the committed-in-transaction order. `redeemCouponUsage`, `releaseCouponUsage`, `expireCouponReservation`, and `reverseCouponUsage` perform state/counter transitions. `expireCouponReservationsForOrder` only finds due reservations; call it inside the existing order expiry transaction with stock release and order state changes. Do not run a coupon-only reaper that can release capacity while stock remains reserved. MongoDB TTL is not used because it cannot maintain counters or coordinate order state.

Order creation calculates from authoritative product data and creates the order, stock reservation, coupon reservation, order snapshot, and consumed checkout authorization in one transaction. The 15-minute order reservation expiry is also used for coupon reservations. Failed payment attempts leave the coupon reserved while the order remains payable; payment retries reuse that order reservation. On valid capture, coupon redemption commits with order/payment state and stock commitment. On order expiry, coupon expiry commits with stock release and the order state. Late captures preserve `refund_pending` and cannot redeem an expired/released coupon.

The order reaper reconciles coupon counters from redemption records for the expiring order before applying the expiry transition. `reconcileCouponUsageCounters` is also available as a caller-transaction-owned repair operation; it rebuilds global and verified-customer counters from reservation states. Counter repair writes the Coupon document in the transaction, so it conflicts and retries against concurrent reservation transitions rather than overwriting them from an unprotected snapshot. Do not use MongoDB TTL deletion to change counters.

There is no verified full-refund transition or refund processor in the current payment architecture, so coupon reversals are not connected to production behavior. Partial refunds do not restore coupon usage.

## Per-customer limits

`CouponCustomerUsage` has a unique `(coupon, customer)` bucket with reserved and redeemed counters. A configured per-customer cap uses a conditional atomic update against the sum of those counters. It requires an explicitly supplied verified customer ID. Guest contact fields are not accepted as identity. The present application has no guest verification flow, so guest use of a coupon with a per-customer limit is rejected.

Admin edits increment `Coupon.revision`; existing reservations preserve their original `couponTerms` and applied discount. Deactivation prevents new reservations but does not cancel committed ones. An admin cannot lower the global limit below reserved plus redeemed capacity, or the per-customer limit below any customer's current reserved plus redeemed usage. Clearing a limit is allowed.

The isolated lifecycle integration suite uses `COUPON_TEST_MONGO_URI`, or falls back to `CHECKOUT_TEST_MONGO_URI`, only when it targets an unused, credential-free local `rs0` database. It creates a unique database name and drops only that database.

## Not integrated yet

The existing payment signature verification and provider interactions are unchanged. Capture idempotency remains enforced by the payment/order state transition and coupon reservation state. The webhook event record remains the event-level deduplication layer; distinct or retried capture events converge on the same idempotent capture transaction. There is no cancellation endpoint or full-refund processor; if either is added, coupon release/reversal must be added to that same transaction.
