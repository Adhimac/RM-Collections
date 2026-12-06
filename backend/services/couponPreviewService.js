import mongoose from 'mongoose';
import CheckoutSession from '../models/CheckoutSession.js';
import Coupon from '../models/Coupon.js';
import { hashCheckoutAuthorization } from './checkoutAuthorizationService.js';
import { calculateCouponDiscount, CouponError } from './couponService.js';
import {
  assertCheckoutAuthorizationUsable,
  buildCheckoutPreviewItems,
  getTotals,
  OrderError,
} from './orderService.js';

function validatePreviewRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new CouponError('Request body must be an object.', 'INVALID_REQUEST');
  const allowed = new Set(['checkoutAuthorization', 'code', 'items']);
  if (Object.keys(body).some((key) => !allowed.has(key)))
    throw new CouponError('Only checkoutAuthorization, code, and items are accepted.', 'INVALID_REQUEST');
  if (typeof body.checkoutAuthorization !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.checkoutAuthorization))
    throw new OrderError('A valid checkout authorization is required.', 'CHECKOUT_AUTHORIZATION_REQUIRED', 401);
  if (typeof body.code !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(body.code.trim()))
    throw new CouponError('Enter a valid coupon code.', 'INVALID_COUPON_CODE');
  return { code: body.code.trim().toUpperCase() };
}

export async function previewCheckoutCoupon(body) {
  const { code } = validatePreviewRequest(body);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const checkout = await CheckoutSession.findOne({
        tokenHash: hashCheckoutAuthorization(body.checkoutAuthorization),
      }).session(session);
      assertCheckoutAuthorizationUsable(checkout);

      // Reuses checkout's product, category, variant, price, and quantity rules;
      // checkStock is read-only and never reserves inventory.
      const items = await buildCheckoutPreviewItems(body.items, session);
      const coupon = await Coupon.findOne({ code }).session(session);
      if (!coupon) throw new CouponError('This coupon code was not found.', 'COUPON_NOT_FOUND', 404);
      if (coupon.applicableTo === 'selected_products') {
        const allowedProducts = new Set((coupon.applicableProducts ?? []).map(String));
        if (!items.some((item) => allowedProducts.has(String(item.product))))
          throw new CouponError('This coupon does not apply to the products in your cart.', 'COUPON_NOT_APPLICABLE', 409);
      }

      // Guest identities are intentionally omitted. calculateCouponDiscount rejects
      // per-customer-limited coupons without a verified identity.
      const discount = calculateCouponDiscount(coupon, items.map((item) => ({
        productId: item.product,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      })));
      const subtotalPaise = items.reduce(
        (sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity,
        0
      );
      if (!Number.isSafeInteger(subtotalPaise))
        throw new OrderError('Order total is outside the supported range.', 'INVALID_ORDER_TOTAL');
      const totals = getTotals(subtotalPaise);
      const discountPaise = Math.round(discount.discountAmount * 100);
      const payablePaise = Math.round(totals.payableAmount * 100) - discountPaise;
      if (payablePaise <= 0)
        throw new OrderError('Order payable amount must be greater than zero.', 'INVALID_ORDER_TOTAL');

      return {
        valid: true,
        couponCode: coupon.code,
        subtotal: subtotalPaise / 100,
        discountAmount: discountPaise / 100,
        shippingCharge: totals.shippingCharge,
        taxAmount: totals.taxAmount,
        payableAmount: payablePaise / 100,
        currency: 'INR',
        message: 'Coupon applied to this cart.',
      };
    });
  } finally {
    await session.endSession();
  }
}
