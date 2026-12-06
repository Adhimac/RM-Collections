import mongoose from 'mongoose';
const { Schema, model, models } = mongoose;
const couponRedemptionSchema = new Schema({
  coupon: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
  order: { type: Schema.Types.ObjectId, ref: 'Order', default: undefined },
  checkoutSession: { type: Schema.Types.ObjectId, ref: 'CheckoutSession', required: true },
  // Stable server-owned idempotency key, never a guest contact detail.
  checkoutKey: { type: String, required: true, trim: true, maxlength: 160 },
  verifiedCustomer: { type: Schema.Types.ObjectId, ref: 'Customer', default: undefined },
  reservationExpiresAt: { type: Date, required: true },
  appliedDiscountAmount: { type: Number, min: 0, required: true },
  couponRevision: { type: Number, min: 1, required: true },
  couponTerms: {
    code: { type: String, required: true },
    discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
    discountValue: { type: Number, required: true },
    applicableTo: { type: String, enum: ['entire_store', 'selected_products'], required: true },
    applicableProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    minimumOrderValue: { type: Number, required: true },
    maximumDiscountAmount: { type: Number, default: undefined },
  },
  state: { type: String, enum: ['reserved', 'redeemed', 'released', 'expired', 'refunded'], default: 'reserved', required: true },
  reservedAt: { type: Date, required: true },
  redeemedAt: { type: Date, default: null },
  releasedAt: { type: Date, default: null },
  expiredAt: { type: Date, default: null },
  refundedAt: { type: Date, default: null },
  releaseReason: { type: String, trim: true, maxlength: 120, default: '' },
}, { timestamps: true, versionKey: false });
couponRedemptionSchema.index({ coupon: 1, checkoutKey: 1 }, { unique: true });
couponRedemptionSchema.index({ coupon: 1, checkoutSession: 1 }, { unique: true });
couponRedemptionSchema.index({ order: 1 }, { unique: true, sparse: true });
couponRedemptionSchema.index({ state: 1, reservationExpiresAt: 1, order: 1 });
couponRedemptionSchema.index({ coupon: 1, verifiedCustomer: 1, state: 1 });
const CouponRedemption = models.CouponRedemption || model('CouponRedemption', couponRedemptionSchema);
export default CouponRedemption;
