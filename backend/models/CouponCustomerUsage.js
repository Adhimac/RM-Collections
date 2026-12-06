import mongoose from 'mongoose';
const { Schema, model, models } = mongoose;
const couponCustomerUsageSchema = new Schema({
  coupon: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
  customer: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  reservedCount: { type: Number, min: 0, validate: Number.isInteger, default: 0, required: true },
  redeemedCount: { type: Number, min: 0, validate: Number.isInteger, default: 0, required: true },
}, { timestamps: true, versionKey: false });
couponCustomerUsageSchema.index({ coupon: 1, customer: 1 }, { unique: true });
const CouponCustomerUsage = models.CouponCustomerUsage || model('CouponCustomerUsage', couponCustomerUsageSchema);
export default CouponCustomerUsage;
