import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const paymentWebhookEventSchema = new Schema(
  {
    providerEventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    status: {
      type: String,
      enum: ['processing', 'processed', 'failed'],
      default: 'processing',
      required: true,
    },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const PaymentWebhookEvent =
  models.PaymentWebhookEvent || model('PaymentWebhookEvent', paymentWebhookEventSchema);
export default PaymentWebhookEvent;
