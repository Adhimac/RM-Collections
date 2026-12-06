import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const paymentSchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    provider: { type: String, enum: ['razorpay'], required: true, default: 'razorpay' },
    providerOrderId: { type: String, default: undefined, unique: true, sparse: true },
    providerPaymentId: { type: String, default: undefined, unique: true, sparse: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ['INR'], default: 'INR', required: true },
    status: {
      type: String,
      enum: ['pending', 'initiated', 'paid', 'failed', 'refunded'],
      default: 'pending',
      required: true,
    },
    providerResponseReference: { type: Schema.Types.Mixed, default: null },
    webhookProcessingStatus: {
      type: String,
      enum: ['not_received', 'processing', 'processed', 'failed'],
      default: 'not_received',
      required: true,
    },
    failureCode: { type: String, default: '' },
    failureDescription: { type: String, default: '' },
    capturedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ order: 1, createdAt: -1 });
const Payment = models.Payment || model('Payment', paymentSchema);
export default Payment;
