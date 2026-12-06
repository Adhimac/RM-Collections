import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const couponSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 1,
      maxlength: 40,
      match: /^[A-Z0-9][A-Z0-9_-]*$/,
      unique: true,
    },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
    // INR amounts use the same rupee representation as Product.price; arithmetic is in paise.
    discountValue: { type: Number, required: true, min: 0 },
    applicableTo: {
      type: String,
      enum: ['entire_store', 'selected_products'],
      required: true,
      default: 'entire_store',
    },
    applicableProducts: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
    },
    minimumOrderValue: { type: Number, min: 0, default: 0, required: true },
    maximumDiscountAmount: { type: Number, min: 0, default: undefined },
    startAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    totalUsageLimit: { type: Number, min: 1, validate: Number.isInteger, default: undefined },
    perCustomerUsageLimit: { type: Number, min: 1, validate: Number.isInteger, default: undefined },
    reservedCount: { type: Number, min: 0, validate: Number.isInteger, default: 0, required: true },
    redeemedCount: { type: Number, min: 0, validate: Number.isInteger, default: 0, required: true },
    counterReconciliationVersion: { type: Number, min: 0, validate: Number.isInteger, default: 0, required: true },
    revision: { type: Number, min: 1, validate: Number.isInteger, default: 1, required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true, versionKey: false }
);

couponSchema.path('discountValue').validate(function validateDiscountValue(value) {
  if (!Number.isFinite(value) || Math.round(value * 100) !== value * 100) return false;
  return this.discountType === 'percentage' ? value > 0 && value <= 100 : value > 0;
}, 'Discount must be positive, use at most two decimals, and percentage cannot exceed 100.');
for (const field of ['minimumOrderValue', 'maximumDiscountAmount']) {
  couponSchema.path(field).validate(
    (value) => value === undefined || (Number.isFinite(value) && Math.round(value * 100) === value * 100),
    `${field} must be a non-negative INR amount with at most two decimals.`
  );
}
couponSchema.path('maximumDiscountAmount').validate(function percentageCap(value) {
  return value === undefined || this.discountType === 'percentage';
}, 'maximumDiscountAmount is only valid for percentage discounts.');
couponSchema.path('applicableProducts').validate(function selectedProducts(products) {
  return this.applicableTo === 'selected_products'
    ? products.length > 0 && new Set(products.map(String)).size === products.length
    : products.length === 0;
}, 'Selected-product coupons require unique product references; whole-store coupons cannot list products.');
couponSchema.path('expiresAt').validate(function validWindow(value) {
  return value instanceof Date && this.startAt instanceof Date && value > this.startAt;
}, 'expiresAt must be later than startAt.');
couponSchema.index({ isActive: 1, startAt: 1, expiresAt: 1 });
const Coupon = models.Coupon || model('Coupon', couponSchema);
export default Coupon;
