import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.js';
import Product from '../models/Product.js';
import {
  expireCouponReservationsForOrder,
  reconcileCouponUsageCountersForOrder,
  redeemCouponUsage,
  releaseCouponReservationsForOrder,
} from './couponService.js';
import { findAuthorizedOrderDocument, OrderError, serializeOrder } from './orderService.js';

export class PaymentError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'PaymentError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function getCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret)
    throw new PaymentError(
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.',
      'PAYMENT_PROVIDER_NOT_CONFIGURED',
      503
    );
  return { keyId, keySecret };
}

export function assertPaymentProviderConfigured() {
  return getCredentials().keyId;
}

function razorpayClient() {
  const { keyId, keySecret } = getCredentials();
  return { client: new Razorpay({ key_id: keyId, key_secret: keySecret }), keyId, keySecret };
}

export function acquirePaymentInitializationLock(orderId, now, lockToken) {
  return Order.findOneAndUpdate(
    {
      _id: orderId,
      status: 'pending_payment',
      paymentStatus: { $in: ['pending', 'initiated'] },
      reservationExpiresAt: { $gt: now },
      $or: [
        { paymentInitializationExpiresAt: null },
        { paymentInitializationExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        paymentInitializationToken: lockToken,
        paymentInitializationExpiresAt: new Date(now.getTime() + 30_000),
      },
    },
    { new: true }
  );
}

function inrPaise(amount) {
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise) || paise < 1)
    throw new PaymentError(
      'Payment amount is outside the supported range.',
      'INVALID_PAYMENT_AMOUNT',
      409
    );
  return paise;
}

export async function createRazorpayOrderWithGateway(client, order) {
  const amount = inrPaise(order.payableAmount);
  const providerOrder = await client.orders.create({
    amount,
    currency: 'INR',
    receipt: order.orderNumber,
    notes: { orderNumber: order.orderNumber },
    partial_payment: false,
  });
  if (!providerOrder?.id || providerOrder.amount !== amount || providerOrder.currency !== 'INR')
    throw new PaymentError(
      'Payment provider returned an invalid order response.',
      'PAYMENT_PROVIDER_ERROR',
      502
    );
  return providerOrder;
}

export async function fetchAndValidateRazorpayPayment(
  client,
  paymentId,
  expectedOrderId,
  expectedAmount
) {
  const entity = await client.payments.fetch(paymentId);
  if (
    entity.order_id !== expectedOrderId ||
    entity.amount !== expectedAmount ||
    entity.currency !== 'INR'
  )
    throw new PaymentError(
      'Payment details do not match the expected order.',
      'PAYMENT_REFERENCE_MISMATCH',
      409
    );
  return entity;
}

export function verifyHmac(secret, message, signature) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(message).digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function groupOrderItems(order) {
  const grouped = new Map();
  for (const item of order.items) {
    const key = `${item.product}:${item.variantSku ?? ''}`;
    const prior = grouped.get(key);
    if (prior) prior.quantity += item.quantity;
    else
      grouped.set(key, {
        product: item.product,
        variantSku: item.variantSku ?? '',
        quantity: item.quantity,
      });
  }
  return [...grouped.values()];
}

async function releaseReservedStock(order, session) {
  for (const item of groupOrderItems(order)) {
    let result;
    if (item.variantSku) {
      result = await Product.updateOne(
        {
          _id: item.product,
          variants: {
            $elemMatch: { sku: item.variantSku, reservedStock: { $gte: item.quantity } },
          },
        },
        { $inc: { 'variants.$.reservedStock': -item.quantity } },
        { session }
      );
    } else {
      result = await Product.updateOne(
        { _id: item.product, reservedStock: { $gte: item.quantity } },
        { $inc: { reservedStock: -item.quantity } },
        { session }
      );
    }
    if (result.modifiedCount !== 1)
      throw new PaymentError(
        'Inventory reservation could not be safely released.',
        'INVENTORY_RESERVATION_ERROR',
        500
      );
  }
}

async function commitReservedStock(order, session) {
  for (const item of groupOrderItems(order)) {
    let result;
    if (item.variantSku) {
      result = await Product.updateOne(
        {
          _id: item.product,
          variants: {
            $elemMatch: {
              sku: item.variantSku,
              stock: { $gte: item.quantity },
              reservedStock: { $gte: item.quantity },
            },
          },
        },
        {
          $inc: { 'variants.$.stock': -item.quantity, 'variants.$.reservedStock': -item.quantity },
        },
        { session }
      );
    } else {
      result = await Product.updateOne(
        {
          _id: item.product,
          stock: { $gte: item.quantity },
          reservedStock: { $gte: item.quantity },
        },
        { $inc: { stock: -item.quantity, reservedStock: -item.quantity } },
        { session }
      );
    }
    if (result.modifiedCount !== 1)
      throw new PaymentError(
        'Reserved inventory could not be committed safely.',
        'INVENTORY_COMMIT_ERROR',
        409
      );
  }
}

async function findPaymentOrder(providerOrderId, session) {
  const payment = await Payment.findOne({ providerOrderId }).session(session);
  if (!payment)
    throw new PaymentError('Payment reference was not found.', 'PAYMENT_NOT_FOUND', 404);
  const order = await Order.findById(payment.order).session(session);
  if (!order) throw new PaymentError('Order was not found.', 'ORDER_NOT_FOUND', 404);
  return { payment, order };
}

export async function markCaptured({
  providerOrderId,
  providerPaymentId,
  amount,
  currency,
  reference = null,
}) {
  const session = await mongoose.startSession();
  let output;
  try {
    await session.withTransaction(async () => {
      const { payment, order } = await findPaymentOrder(providerOrderId, session);
      if (
        payment.amount !== amount ||
        payment.currency !== currency ||
        amount !== inrPaise(order.payableAmount) ||
        currency !== 'INR'
      )
        throw new PaymentError(
          'Captured payment amount or currency does not match the order.',
          'PAYMENT_AMOUNT_MISMATCH',
          409
        );
      if (payment.providerPaymentId && payment.providerPaymentId !== providerPaymentId)
        throw new PaymentError(
          'A different payment is already associated with this payment attempt.',
          'PAYMENT_REFERENCE_MISMATCH',
          409
        );
      if (payment.status === 'paid' && order.paymentStatus === 'paid') {
        output = { order: serializeOrder(order), duplicate: true };
        return;
      }

      const now = new Date();
      const isCurrentAttempt = order.payment?.equals?.(payment._id) ?? false;
      const reservationValid =
        isCurrentAttempt &&
        order.status === 'pending_payment' &&
        order.reservationExpiresAt > now;
      if (reservationValid) {
        if (order.couponReservation)
          await reconcileCouponUsageCountersForOrder(order._id, { session });
        await commitReservedStock(order, session);
        if (order.couponReservation)
          await redeemCouponUsage(order.couponReservation, { session, now });
        order.status = 'confirmed';
        order.paidAt = now;
      } else {
        if (order.status === 'pending_payment') await releaseReservedStock(order, session);
        if (order.couponReservation) {
          await reconcileCouponUsageCountersForOrder(order._id, { session });
          await releaseCouponReservationsForOrder(order._id, { session, now, reason: 'late_capture' });
        }
        order.status = 'refund_pending';
      }
      order.paymentStatus = 'paid';
      if (payment._id.equals(order.payment ?? payment._id) || !order.payment)
        order.payment = payment._id;
      await order.save({ session });
      payment.providerPaymentId = providerPaymentId;
      payment.status = 'paid';
      payment.capturedAt = now;
      payment.providerResponseReference = reference;
      await payment.save({ session });
      output = { order: serializeOrder(order), duplicate: false };
    });
  } finally {
    await session.endSession();
  }
  return output;
}

export async function markFailed(providerOrderId, providerPaymentId, failure = {}) {
  const session = await mongoose.startSession();
  let output;
  try {
    await session.withTransaction(async () => {
      const { payment, order } = await findPaymentOrder(providerOrderId, session);
      if (payment.status === 'paid') {
        output = { order: serializeOrder(order), duplicate: true };
        return;
      }
      if (
        payment.providerPaymentId &&
        providerPaymentId &&
        payment.providerPaymentId !== providerPaymentId
      )
        throw new PaymentError(
          'Payment reference does not match.',
          'PAYMENT_REFERENCE_MISMATCH',
          409
        );
      const isCurrentAttempt = order.payment?.equals?.(payment._id) ?? false;
      if (isCurrentAttempt && order.status === 'pending_payment' && order.reservationExpiresAt > new Date()) {
        // Keep the reservation until its normal expiry so the guest can retry payment safely.
        order.paymentStatus = 'pending';
        await order.save({ session });
      }
      payment.status = 'failed';
      payment.failureCode = typeof failure.code === 'string' ? failure.code.slice(0, 100) : '';
      payment.failureDescription =
        typeof failure.description === 'string' ? failure.description.slice(0, 500) : '';
      if (providerPaymentId) payment.providerPaymentId = providerPaymentId;
      await payment.save({ session });
      output = { order: serializeOrder(order), duplicate: false };
    });
  } finally {
    await session.endSession();
  }
  return output;
}

export async function createProviderOrder(
  { orderNumber, orderAccessToken },
  createClient = razorpayClient
) {
  const order = await findAuthorizedOrderDocument(orderNumber, orderAccessToken);
  const now = new Date();
  if (
    order.status !== 'pending_payment' ||
    !['pending', 'initiated'].includes(order.paymentStatus) ||
    order.reservationExpiresAt <= now
  )
    throw new OrderError(
      'This order is no longer available for payment.',
      'ORDER_PAYMENT_UNAVAILABLE',
      409
    );
  if (order.payment) {
    const existingPayment = await Payment.findById(order.payment);
    if (existingPayment?.status === 'initiated' && existingPayment.providerOrderId) {
      return {
        keyId: getCredentials().keyId,
        providerOrderId: existingPayment.providerOrderId,
        amount: existingPayment.amount,
        currency: existingPayment.currency,
        orderNumber: order.orderNumber,
      };
    }
  }

  const lockToken = randomUUID();
  const locked = await acquirePaymentInitializationLock(order._id, now, lockToken);
  if (!locked) {
    const latest = await Order.findById(order._id);
    const existingPayment = latest?.payment ? await Payment.findById(latest.payment) : null;
    if (existingPayment?.providerOrderId && existingPayment.status === 'initiated')
      return {
        keyId: getCredentials().keyId,
        providerOrderId: existingPayment.providerOrderId,
        amount: existingPayment.amount,
        currency: existingPayment.currency,
        orderNumber: order.orderNumber,
      };
    throw new PaymentError(
      'A payment order is already being initialized. Try again shortly.',
      'PAYMENT_INITIALIZATION_IN_PROGRESS',
      409
    );
  }

  let providerOrder;
  let keyId;
  try {
    const gateway = createClient();
    keyId = gateway.keyId;
    providerOrder = await createRazorpayOrderWithGateway(gateway.client, order);
  } catch (error) {
    await Order.updateOne(
      { _id: order._id, paymentInitializationToken: lockToken },
      { $unset: { paymentInitializationToken: 1, paymentInitializationExpiresAt: 1 } }
    );
    if (error instanceof PaymentError) throw error;
    throw new PaymentError(
      'Could not create a payment order with Razorpay.',
      'PAYMENT_PROVIDER_ERROR',
      502
    );
  }

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const current = await Order.findOne({
        _id: order._id,
        paymentInitializationToken: lockToken,
        status: 'pending_payment',
      }).session(session);
      if (!current)
        throw new PaymentError(
          'Order is no longer available for payment.',
          'ORDER_PAYMENT_UNAVAILABLE',
          409
        );
      const amount = inrPaise(current.payableAmount);
      const [payment] = await Payment.create(
        [
          {
            order: current._id,
            provider: 'razorpay',
            providerOrderId: providerOrder.id,
            amount,
            currency: 'INR',
            status: 'initiated',
            providerResponseReference: {
              id: providerOrder.id,
              status: providerOrder.status ?? 'created',
            },
          },
        ],
        { session }
      );
      current.payment = payment._id;
      current.paymentStatus = 'initiated';
      current.paymentInitializationToken = null;
      current.paymentInitializationExpiresAt = null;
      await current.save({ session });
      result = {
        keyId,
        providerOrderId: providerOrder.id,
        amount,
        currency: 'INR',
        orderNumber: current.orderNumber,
      };
    });
  } finally {
    await session.endSession();
  }
  return result;
}

export async function verifyProviderPayment(
  {
    orderNumber,
    orderAccessToken,
    providerOrderId,
    providerPaymentId,
    signature,
  },
  createClient = razorpayClient
) {
  const order = await findAuthorizedOrderDocument(orderNumber, orderAccessToken);
  const payment = await Payment.findOne({ order: order._id, providerOrderId });
  if (!payment)
    throw new PaymentError(
      'Payment attempt was not found for this order.',
      'PAYMENT_NOT_FOUND',
      404
    );
  const { client, keySecret } = createClient();
  if (!verifyHmac(keySecret, `${providerOrderId}|${providerPaymentId}`, signature))
    throw new PaymentError('Payment signature is invalid.', 'INVALID_PAYMENT_SIGNATURE', 400);
  let providerPayment;
  try {
    providerPayment = await fetchAndValidateRazorpayPayment(
      client,
      providerPaymentId,
      providerOrderId,
      payment.amount
    );
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    throw new PaymentError(
      'Could not verify the payment with Razorpay. Retry verification.',
      'PAYMENT_PROVIDER_ERROR',
      502
    );
  }
  if (providerPayment.status === 'captured') {
    const result = await markCaptured({
      providerOrderId,
      providerPaymentId,
      amount: providerPayment.amount,
      currency: providerPayment.currency,
      reference: {
        id: providerPayment.id,
        order_id: providerPayment.order_id,
        status: providerPayment.status,
      },
    });
    return {
      ...result,
      verified: true,
      paymentOutcome: result.order.paymentOutcome,
    };
  }
  if (providerPayment.status === 'failed') {
    const result = await markFailed(
      providerOrderId,
      providerPaymentId,
      providerPayment.error ?? {}
    );
    return {
      ...result,
      verified: false,
      paymentOutcome: result.order.paymentOutcome,
    };
  }
  await Payment.updateOne(
    { _id: payment._id, status: { $ne: 'paid' } },
    {
      $set: {
        providerPaymentId,
        status: 'initiated',
        providerResponseReference: {
          id: providerPayment.id,
          order_id: providerPayment.order_id,
          status: providerPayment.status,
        },
      },
    }
  );
  const updatedOrder = await Order.findById(order._id).then((doc) => serializeOrder(doc));
  return {
    order: updatedOrder,
    verified: false,
    pendingCapture: true,
    paymentOutcome: updatedOrder.paymentOutcome,
  };
}

export function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret)
    throw new PaymentError(
      'Razorpay webhook verification is not configured. Set RAZORPAY_WEBHOOK_SECRET.',
      'WEBHOOK_NOT_CONFIGURED',
      503
    );
  return verifyHmac(secret, rawBody, signature);
}

export async function processRazorpayWebhook({ rawBody, signature, eventId }) {
  if (!Buffer.isBuffer(rawBody))
    throw new PaymentError(
      'Webhook body must be supplied as raw bytes.',
      'INVALID_WEBHOOK_BODY',
      400
    );
  if (!verifyWebhookSignature(rawBody, signature))
    throw new PaymentError('Webhook signature is invalid.', 'INVALID_WEBHOOK_SIGNATURE', 400);
  if (typeof eventId !== 'string' || !eventId || eventId.length > 200)
    throw new PaymentError('Webhook event ID is required.', 'WEBHOOK_EVENT_ID_REQUIRED', 400);
  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new PaymentError('Webhook payload is invalid JSON.', 'INVALID_WEBHOOK_BODY', 400);
  }
  const type = payload.event;
  const entity = payload.payload?.payment?.entity;
  if (!['payment.captured', 'payment.failed'].includes(type) || !entity?.order_id || !entity?.id) {
    await PaymentWebhookEvent.updateOne(
      { providerEventId: eventId },
      {
        $setOnInsert: {
          providerEventId: eventId,
          eventType: String(type ?? 'unknown'),
          status: 'processed',
          processedAt: new Date(),
        },
      },
      { upsert: true }
    );
    return { duplicate: false, ignored: true };
  }
  const prior = await PaymentWebhookEvent.findOne({ providerEventId: eventId });
  if (prior?.status === 'processed') return { duplicate: true };
  let event;
  try {
    event = await PaymentWebhookEvent.findOneAndUpdate(
      { providerEventId: eventId },
      { $set: { eventType: type, status: 'processing' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error?.code === 11000) return { duplicate: true };
    throw error;
  }
  try {
    let result;
    if (type === 'payment.captured') {
      if (entity.status !== 'captured')
        throw new PaymentError(
          'Captured webhook status is invalid.',
          'INVALID_WEBHOOK_PAYMENT',
          400
        );
      result = await markCaptured({
        providerOrderId: entity.order_id,
        providerPaymentId: entity.id,
        amount: entity.amount,
        currency: entity.currency,
        reference: { id: entity.id, order_id: entity.order_id, status: entity.status },
      });
    } else {
      result = await markFailed(entity.order_id, entity.id, entity.error ?? {});
    }
    await PaymentWebhookEvent.updateOne(
      { _id: event._id },
      {
        $set: {
          status: 'processed',
          processedAt: new Date(),
          payment:
            (await Payment.findOne({ providerOrderId: entity.order_id }).select('_id'))?._id ??
            null,
        },
      }
    );
    await Payment.updateOne(
      { providerOrderId: entity.order_id },
      { $set: { webhookProcessingStatus: 'processed' } }
    );
    return { duplicate: Boolean(result.duplicate) };
  } catch (error) {
    await PaymentWebhookEvent.updateOne({ _id: event._id }, { $set: { status: 'failed' } });
    await Payment.updateOne(
      { providerOrderId: entity.order_id },
      { $set: { webhookProcessingStatus: 'failed' } }
    );
    throw error;
  }
}

export async function releaseExpiredOrderReservation(orderId) {
  const session = await mongoose.startSession();
  let released = false;
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const order = await Order.findOne({
        _id: orderId,
        status: 'pending_payment',
        reservationExpiresAt: { $lte: now },
      }).session(session);
      if (!order) return;
      if (order.couponReservation)
        await reconcileCouponUsageCountersForOrder(order._id, { session });
      await releaseReservedStock(order, session);
      if (order.couponReservation)
        await expireCouponReservationsForOrder(order._id, { session, now });
      order.status = 'payment_failed';
      order.paymentStatus = 'failed';
      await order.save({ session });
      if (order.payment)
        await Payment.updateOne(
          { _id: order.payment, status: { $ne: 'paid' } },
          { $set: { status: 'failed', failureCode: 'ORDER_EXPIRED' } },
          { session }
        );
      released = true;
    });
  } finally {
    await session.endSession();
  }
  return released;
}

export async function releaseExpiredOrderReservations(batchSize = 100) {
  const now = new Date();
  const expiredIds = await Order.find({
    status: 'pending_payment',
    reservationExpiresAt: { $lte: now },
  })
    .select('_id')
    .limit(batchSize)
    .lean();
  let released = 0;
  for (const { _id } of expiredIds) if (await releaseExpiredOrderReservation(_id)) released += 1;
  return released;
}

export async function startReservationReaper() {
  const run = () =>
    releaseExpiredOrderReservations().catch((error) => {
      console.error(`Order reservation cleanup failed (${error.name}).`);
    });
  await run();
  const timer = setInterval(run, 30_000);
  timer.unref();
  return timer;
}

export async function listAdminOrders(query = {}) {
  const allowed = new Set(['page', 'limit', 'status', 'search']);
  if (Object.keys(query).some((key) => !allowed.has(key)))
    throw new PaymentError('Unsupported order query parameter.', 'INVALID_QUERY');
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1_000_000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new PaymentError('Invalid order pagination.', 'INVALID_QUERY');
  if (
    query.status &&
    ![
      'pending_payment',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'payment_failed',
      'refund_pending',
      'refunded',
    ].includes(query.status)
  )
    throw new PaymentError('Invalid order status filter.', 'INVALID_QUERY');
  if (
    query.search !== undefined &&
    (typeof query.search !== 'string' || !query.search.trim() || query.search.length > 100)
  )
    throw new PaymentError('Order search must contain 1 to 100 characters.', 'INVALID_QUERY');
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const pattern = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { orderNumber: new RegExp(pattern, 'i') },
      { 'customerSnapshot.name': new RegExp(pattern, 'i') },
      { 'customerSnapshot.mobileNumber': new RegExp(pattern, 'i') },
      { 'customerSnapshot.verifiedMobile': new RegExp(pattern, 'i') },
    ];
  }
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
  ]);
  return {
    items: orders.map(serializeOrder),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getAdminOrder(id) {
  if (!mongoose.isValidObjectId(id))
    throw new PaymentError('Order ID is invalid.', 'INVALID_ORDER_ID');
  const order = await Order.findById(id);
  if (!order) throw new PaymentError('Order was not found.', 'ORDER_NOT_FOUND', 404);
  return serializeOrder(order);
}

const FULFILMENT_TRANSITIONS = {
  confirmed: new Set(['processing']),
  processing: new Set(['shipped']),
  shipped: new Set(['delivered']),
  delivered: new Set(),
};

export function canTransitionAdminOrderStatus(currentStatus, paymentStatus, nextStatus) {
  return (
    paymentStatus === 'paid' && Boolean(FULFILMENT_TRANSITIONS[currentStatus]?.has(nextStatus))
  );
}

export async function updateAdminOrderStatus(id, status) {
  if (!mongoose.isValidObjectId(id))
    throw new PaymentError('Order ID is invalid.', 'INVALID_ORDER_ID');
  if (!['processing', 'shipped', 'delivered'].includes(status))
    throw new PaymentError(
      'Admin can only set processing, shipped, or delivered status.',
      'INVALID_ORDER_STATUS'
    );
  const order = await Order.findById(id);
  if (!order) throw new PaymentError('Order was not found.', 'ORDER_NOT_FOUND', 404);
  if (!canTransitionAdminOrderStatus(order.status, order.paymentStatus, status))
    throw new PaymentError(
      `Order cannot transition from ${order.status} to ${status}.`,
      'INVALID_ORDER_TRANSITION',
      409
    );
  order.status = status;
  if (status === 'shipped') order.shippedAt = new Date();
  if (status === 'delivered') order.deliveredAt = new Date();
  await order.save();
  return serializeOrder(order);
}
