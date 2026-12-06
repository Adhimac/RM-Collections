# Known Limitations

## Payment and refunds

- The code handles payment capture/failure events and maintains payment state, but there is no complete refund processor or user/admin refund workflow confirmed in the current routes. Coupon reversal support must not be interpreted as a production refund system; partial refunds do not restore coupon usage automatically.
- Razorpay hosted Test Mode success/failure, real capture verification, and retry completion have not been completed in live browser testing. The automated browser test creates a provider order and confirms retry reuse, then blocks hosted checkout.
- No Razorpay webhook delivery was exercised end-to-end by Playwright. Webhook signature and lifecycle behavior have backend test coverage, but provider delivery/configuration remains operational verification work.
- A late capture after an expired order follows `refund_pending`; no automatic refund processor is present.

## Customer identity

- OTP-free guest checkout does not verify mobile numbers or email addresses and does not create Customer records from guest orders.
- `Customer` has no explicit verified-identity field. Verified-customer coupon limits therefore need an authoritative identity source before they can be relied upon for real customer accounts. Guest contact details are not identity keys.

## Coupon lifecycle

- Coupon capacity can be reserved and redeemed/released/expired transactionally with order/payment lifecycle. Full refund restoration is not integrated because the project has no verified full-refund transition path.
- Per-customer limits apply only if a trusted verified Customer reference is supplied; current customer data does not itself establish that verification.

## E2E and operational validation

- `E2E_PAID_ORDER_ID` is optional and the admin paid-order status journey was skipped without a genuine paid order. Never create a fake successful payment to satisfy it.
- A suitable Customer fixture enabled an admin details page journey, but no verification claim is supported by the schema.
- E2E cleanup intentionally leaves fixture records in the isolated database. Review before any manual cleanup; never run destructive cleanup against a production or main application database.
- Playwright tests do not replace assistive-technology, real-device, multi-browser, load, or production deployment reviews.
- Local app setup depends on correct secret provisioning, CORS/trusted-origin values, Cloudinary configuration (if uploads are needed), and replica-set MongoDB availability.
