# Database Documentation

All schemas are Mongoose models in `backend/models/`. ObjectId references below are MongoDB references; order line, address, and coupon term snapshots intentionally preserve values used at purchase time.

## Models and relationships

| Model | Purpose and important data |
|---|---|
| `Category` | Unique slug; name, description/image, active/inactive status, display order. Products reference a category. |
| `Product` | Unique SKU and slug; INR `price`, optional `oldPrice`, images, category reference, sizes/colours, variant SKUs and on-hand/reserved stock, catalog flags/status. A variant product stores stock per variant and omits product-level stock. |
| `Customer` | Admin-visible customer profile with unique normalized mobile, optional email, delivery addresses, and active/inactive account status. **There is no verified-identity field.** Guest checkout does not create or bind a Customer from contact data. |
| `Admin` | Unique normalized email, hidden bcrypt password hash, active/inactive status. |
| `CheckoutSession` | Guest details/address snapshot, hashed authorization token, expiry/consumption, linked order and request fingerprint. Authorization sessions have an expiry index. |
| `Order` | Unique order number and unique checkout session; optional legacy Customer reference, guest customer/address snapshots, authoritative item price/variant snapshots, totals, optional coupon snapshot/reservation reference, payment/order states, access-token hash, stock reservation expiry, and lifecycle timestamps. |
| `Payment` | Order reference, provider order/payment IDs (unique sparse indexes), amount/currency, provider lifecycle state, failure metadata and capture timestamp. |
| `PaymentWebhookEvent` | Unique provider event ID, event type, processing status, optional Payment reference and processing timestamp for duplicate event protection. |
| `Coupon` | Unique normalized uppercase code; discount/applicability rules, product references, schedule, usage limits and reserved/redeemed counters, active status and terms revision. Currency amounts are INR rupees with two-decimal validation; discount arithmetic converts to paise. |
| `CouponRedemption` | One checkout/order coupon reservation, unique coupon+checkout key and coupon+checkout session, sparse unique order, reservation expiry, terms snapshot, discount snapshot and state/timestamps. Optional `verifiedCustomer` is only a server-provided Customer reference, not inferred from guest contact. |
| `CouponCustomerUsage` | Unique coupon+Customer counter pair, with reserved and redeemed counts for explicit verified-identity accounting. |

## Order and payment states

`Order.status`: `pending_payment`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `payment_failed`, `refund_pending`, `refunded`.

`Order.paymentStatus` and `Payment.status`: `pending`, `initiated`, `paid`, `failed`, `refunded`.

Payment outcomes serialized for guest order access include awaiting payment, pending, confirmed, failed, non-payable, refund-pending, and related values derived by `orderService.js`. A late capture after the reservation expires follows the existing `refund_pending` outcome rather than reviving stock/coupon reservations.

## Inventory reservation lifecycle

Product/variant `stock` is on-hand quantity; `reservedStock` is held quantity. Order creation reloads authoritative catalog data and atomically reserves stock within a MongoDB transaction. Successful capture commits reserved stock. Expiry releases reserved stock and marks the order unpayable/failed. A periodic reaper begins at startup and checks every 30 seconds; expired reservation documents are not deleted by TTL. The order reservation duration is 15 minutes in `backend/services/orderService.js`.

## Coupon reservation lifecycle

At order creation, coupon capacity is reserved transactionally alongside stock and order creation. `Coupon.reservedCount + redeemedCount` is checked atomically against any global limit; unlimited coupons have no artificial ceiling. Verified per-customer counters are separate. Guest mobile/email is never used as the customer key.

`CouponRedemption.state` supports `reserved`, `redeemed`, `released`, `expired`, and `refunded`. Successful payment capture redeems once. Order expiry releases/expires once in the same transaction that releases inventory. Payment retries use the order's existing reservation. Reconciliation can rebuild coupon counters from redemption states. Coupon terms are snapshotted/versioned so admin edits do not alter a committed reservation's terms; deactivation blocks new reservations but existing reservations continue.

## Guest versus registered customer behavior

Checkout is OTP-free and guest-authorized. Guest name, mobile, optional email and address are stored on the session/order snapshots. They are not proof of identity and are not used to create a Customer or enforce per-customer coupon limits. Existing Customer records are admin-visible profiles, but the schema does not record identity verification; any per-customer limit requires a trusted verified identity source that is not currently represented by this model.
