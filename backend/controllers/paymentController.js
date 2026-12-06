import { OrderError } from '../services/orderService.js';
import {
  PaymentError,
  createProviderOrder,
  processRazorpayWebhook,
  verifyProviderPayment,
} from '../services/paymentService.js';
import { clearOrderAccessCookie, readOrderAccessCookie } from '../utils/orderAccessCookie.js';

function respondError(response, error) {
  if (error instanceof PaymentError || error instanceof OrderError)
    return response
      .status(error.statusCode)
      .json({ success: false, error: { code: error.code, message: error.message } });
  if (error?.hasErrorLabel?.('TransientTransactionError') || error?.code === 20)
    return response
      .status(503)
      .json({
        success: false,
        error: {
          code: 'TRANSACTIONS_REQUIRED',
          message: 'Payment processing requires MongoDB replica-set transaction support.',
        },
      });
  if (error?.code === 11000)
    return response
      .status(409)
      .json({
        success: false,
        error: {
          code: 'DUPLICATE_PAYMENT_REFERENCE',
          message: 'This payment reference has already been processed.',
        },
      });
  return response
    .status(500)
    .json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    });
}

function requirePlainBody(body, allowedFields) {
  return (
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).every((key) => allowedFields.has(key))
  );
}

export async function createPayment(request, response) {
  if (
    !requirePlainBody(request.body, new Set(['orderNumber', 'orderAccessToken'])) ||
    typeof request.body.orderNumber !== 'string' ||
    (request.body.orderAccessToken !== undefined &&
      typeof request.body.orderAccessToken !== 'string')
  )
    return response
      .status(400)
      .json({
        success: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Only orderNumber and an optional orderAccessToken are accepted.',
        },
      });
  try {
    const payment = await createProviderOrder({
      ...request.body,
      orderAccessToken:
        request.body.orderAccessToken ||
        readOrderAccessCookie(request, request.body.orderNumber, 'payment'),
    });
    response.set('Cache-Control', 'no-store, private');
    return response.status(201).json({ success: true, payment });
  } catch (error) {
    return respondError(response, error);
  }
}

export async function verifyPayment(request, response) {
  const allowed = new Set([
    'orderNumber',
    'orderAccessToken',
    'razorpay_order_id',
    'razorpay_payment_id',
    'razorpay_signature',
  ]);
  const requiredFields = [
    'orderNumber',
    'razorpay_order_id',
    'razorpay_payment_id',
    'razorpay_signature',
  ];
  if (
    !requirePlainBody(request.body, allowed) ||
    requiredFields.some((field) => typeof request.body[field] !== 'string') ||
    (request.body.orderAccessToken !== undefined &&
      typeof request.body.orderAccessToken !== 'string')
  )
    return response
      .status(400)
      .json({
        success: false,
        error: { code: 'INVALID_REQUEST', message: 'Payment verification fields are required.' },
      });
  try {
    const result = await verifyProviderPayment({
      orderNumber: request.body.orderNumber,
      orderAccessToken:
        request.body.orderAccessToken ||
        readOrderAccessCookie(request, request.body.orderNumber, 'payment'),
      providerOrderId: request.body.razorpay_order_id,
      providerPaymentId: request.body.razorpay_payment_id,
      signature: request.body.razorpay_signature,
    });
    response.set('Cache-Control', 'no-store, private');
    if (['confirmed', 'refund_pending', 'failed', 'non_payable'].includes(result.order?.paymentOutcome))
      clearOrderAccessCookie(response, result.order.orderNumber, 'payment');
    return response.status(result.pendingCapture ? 202 : 200).json({ success: true, ...result });
  } catch (error) {
    return respondError(response, error);
  }
}

export async function razorpayWebhook(request, response) {
  try {
    const result = await processRazorpayWebhook({
      rawBody: request.body,
      signature: request.get('x-razorpay-signature'),
      eventId: request.get('x-razorpay-event-id'),
    });
    return response.status(200).json({ success: true, received: true, ...result });
  } catch (error) {
    return respondError(response, error);
  }
}
