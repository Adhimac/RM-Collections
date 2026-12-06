import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const orderItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, required: true, trim: true, maxlength: 80 },
    image: { type: String, default: '', maxlength: 2048 },
    selectedSize: { type: String, default: '' },
    selectedColour: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1, max: 1000, validate: Number.isInteger },
    unitPrice: { type: Number, required: true, min: 0 },
    variantSku: { type: String, default: '' },
  },
  { _id: false }
);

const addressSnapshotSchema = new Schema(
  {
    houseNameOrAddress: { type: String, required: true },
    locality: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    state: { type: String, required: true },
    pinCode: { type: String, required: true, match: /^\d{6}$/ },
    label: { type: String, default: '', maxlength: 40 },
    countryCode: { type: String, enum: ['IN'], required: true, default: 'IN' },
  },
  { _id: false }
);

const couponSnapshotSchema = new Schema({
  code: { type: String, required: true, uppercase: true, trim: true },
  discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
  discountValue: { type: Number, required: true, min: 0 },
  applicableTo: { type: String, enum: ['entire_store', 'selected_products'], required: true },
  applicableProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
  minimumOrderValue: { type: Number, required: true, min: 0 },
  maximumDiscountAmount: { type: Number, min: 0, default: undefined },
  revision: { type: Number, required: true, min: 1 },
}, { _id: false });

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    // Optional for new guest orders; historical customer-linked orders keep their reference.
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    checkoutSession: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      unique: true,
    },
    orderAccessTokenHash: { type: String, required: true, select: false },
    orderAccessTokenExpiresAt: { type: Date, required: true },
    customerSnapshot: {
      name: { type: String, required: true },
      mobileNumber: { type: String, match: /^\+91[6-9]\d{9}$/ },
      email: { type: String, trim: true, lowercase: true, maxlength: 254 },
      // Kept for legacy records only; never set for a guest-provided mobile number.
      verifiedMobile: { type: String, match: /^\+?\d{7,15}$/ },
    },
    deliveryAddress: { type: addressSnapshotSchema, required: true },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [(items) => items.length > 0, 'Order must contain at least one item.'],
    },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, required: true, min: 0, default: 0 },
    couponSnapshot: { type: couponSnapshotSchema, default: undefined },
    couponReservation: { type: Schema.Types.ObjectId, ref: 'CouponRedemption', default: undefined },
    shippingCharge: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, required: true, min: 0, default: 0 },
    payableAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR', required: true },
    paymentStatus: {
      type: String,
      enum: ['pending', 'initiated', 'paid', 'failed', 'refunded'],
      default: 'pending',
      required: true,
    },
    status: {
      type: String,
      enum: [
        'pending_payment',
        'confirmed',
        'processing',
        'shipped',
        'delivered',
        'cancelled',
        'payment_failed',
        'refund_pending',
        'refunded',
      ],
      default: 'pending_payment',
      required: true,
    },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    paymentInitializationToken: { type: String, default: null, select: false },
    paymentInitializationExpiresAt: { type: Date, default: null, select: false },
    reservationExpiresAt: { type: Date, required: true, index: true },
    paidAt: { type: Date, default: null },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, reservationExpiresAt: 1 });
const Order = models.Order || model('Order', orderSchema);
export default Order;
