import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const guestAddressSchema = new Schema(
  {
    houseNameOrAddress: { type: String, required: true, trim: true, maxlength: 500 },
    locality: { type: String, required: true, trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    district: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    pinCode: { type: String, required: true, match: /^\d{6}$/ },
    countryCode: { type: String, enum: ['IN'], required: true, default: 'IN' },
  },
  { _id: false }
);
const guestDetailsSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    mobileNumber: { type: String, required: true, match: /^\+91[6-9]\d{9}$/ },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    deliveryAddress: { type: guestAddressSchema, required: true },
  },
  { _id: false }
);

const checkoutSessionSchema = new Schema(
  {
    // Legacy customer-bound sessions retain their customer/address references.
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    addressId: { type: Schema.Types.ObjectId },
    mobileNumber: { type: String, match: /^\+?\d{7,15}$/ },
    guestDetails: { type: guestDetailsSchema, default: undefined },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    order: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    orderRequestFingerprint: { type: String, default: null, select: false },
  },
  { timestamps: true }
);

checkoutSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const CheckoutSession = models.CheckoutSession || model('CheckoutSession', checkoutSessionSchema);
export default CheckoutSession;
