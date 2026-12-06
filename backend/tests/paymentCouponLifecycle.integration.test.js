import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Coupon from '../models/Coupon.js';
import CouponCustomerUsage from '../models/CouponCustomerUsage.js';
import CouponRedemption from '../models/CouponRedemption.js';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.js';
import Product from '../models/Product.js';
import { hashCheckoutAuthorization, issueCheckoutAuthorization } from '../services/checkoutAuthorizationService.js';
import { createPendingOrder } from '../services/orderService.js';
import {
  createProviderOrder, markCaptured, markFailed, processRazorpayWebhook,
  releaseExpiredOrderReservation, verifyProviderPayment,
} from '../services/paymentService.js';
import { reconcileCouponUsageCounters } from '../services/couponService.js';

const configuredUri = process.env.PAYMENT_COUPON_TEST_MONGO_URI;
const suite = configuredUri ? describe : describe.skip;
const owned = { categories: [], products: [], sessions: [], coupons: [], orders: [], webhookEvents: [] };
const paymentSecret = 'isolated-payment-coupon-secret';
const webhookSecret = 'isolated-payment-coupon-webhook-secret';
let databaseName;
let category;
const oldEnv = { shipping: process.env.SHIPPING_CHARGE_INR, tax: process.env.CHECKOUT_TAX_RATE_BPS, webhook: process.env.RAZORPAY_WEBHOOK_SECRET };

function isolatedUri(value) {
  const uri = new URL(value);
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.port !== '27017' || uri.username || uri.password || uri.searchParams.get('replicaSet') !== 'rs0')
    throw new Error('Payment coupon integration tests require a credential-free local MongoDB rs0 replica set on port 27017.');
  databaseName = `rose_mariya_payment_coupon_it_${Date.now()}_${process.pid}`;
  uri.pathname = `/${databaseName}`;
  return uri.toString();
}

async function fixture({ withCoupon = true, totalUsageLimit } = {}) {
  const suffix = randomBytes(7).toString('hex');
  const product = await Product.create({ sku: `PC-${suffix}`, slug: `payment-coupon-${suffix}`, name: 'Payment coupon fixture', description: 'Isolated integration fixture', price: 50, category: category._id, stock: 8 });
  owned.products.push(product._id);
  const auth = (await issueCheckoutAuthorization({
    name: 'Integration Guest', mobileNumber: '+919876543210',
    deliveryAddress: { houseNameOrAddress: '4 Test Road', locality: 'Test Market', city: 'Kochi', district: 'Ernakulam', state: 'Kerala', pinCode: '682001', countryCode: 'IN' },
  })).checkoutAuthorization;
  const checkout = await CheckoutSession.findOne({ tokenHash: hashCheckoutAuthorization(auth) }).select('+tokenHash');
  owned.sessions.push(checkout._id);
  let coupon = null;
  if (withCoupon) {
    coupon = await Coupon.create({
      code: `PC${suffix.toUpperCase()}`, discountType: 'percentage', discountValue: 10,
      applicableTo: 'entire_store', applicableProducts: [], minimumOrderValue: 0,
      startAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 3_600_000),
      ...(totalUsageLimit == null ? {} : { totalUsageLimit }),
    });
    owned.coupons.push(coupon._id);
  }
  const created = await createPendingOrder({ checkoutAuthorization: auth, items: [{ productId: product._id.toString(), quantity: 2 }], ...(coupon ? { couponCode: coupon.code } : {}) });
  const order = await Order.findById(created.order.id);
  owned.orders.push(order._id);
  const redemption = coupon ? await CouponRedemption.findOne({ order: order._id }) : null;
  return { auth, product, coupon, order, redemption };
}

function makeGatewayFactory() {
  return () => ({ keyId: 'rzp_test_payment_coupon', keySecret: paymentSecret, client: { orders: { create: async ({ amount, currency }) => ({ id: `order_test_${randomUUID().replaceAll('-', '')}`, amount, currency, status: 'created' }) } } });
}

async function initialize(f) {
  return createProviderOrder({ orderNumber: f.order.orderNumber, orderAccessToken: f.auth }, makeGatewayFactory());
}

function paymentFactory(providerOrderId, paymentId, status) {
  return () => ({ keyId: 'rzp_test_payment_coupon', keySecret: paymentSecret, client: { payments: { fetch: async () => {
    const p = await Payment.findOne({ providerOrderId });
    return { id: paymentId, order_id: providerOrderId, amount: p.amount, currency: 'INR', status };
  } } } });
}

function webhookFor(providerOrderId, paymentId, amount, eventId = `evt_${randomUUID()}`) {
  const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: providerOrderId, amount, currency: 'INR', status: 'captured' } } } }));
  const signature = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  owned.webhookEvents.push(eventId);
  return { rawBody, signature, eventId };
}

async function counterSnapshot(couponId) {
  const coupon = await Coupon.findById(couponId).lean();
  return { reservedCount: coupon.reservedCount, redeemedCount: coupon.redeemedCount };
}

suite('payment and coupon lifecycle on isolated MongoDB replica set', { concurrency: false }, () => {
  before(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27017/admin?directConnection=true', { serverSelectionTimeoutMS: 5000 });
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    assert.equal(hello.setName, 'rs0');
    assert.equal(hello.isWritablePrimary, true);
    const uri = isolatedUri(configuredUri);
    const dbs = await admin.listDatabases({ nameOnly: true });
    assert.equal(dbs.databases.some((db) => db.name === databaseName), false, 'Refusing to write to an existing test database.');
    await mongoose.disconnect();
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    process.env.SHIPPING_CHARGE_INR = '0';
    process.env.CHECKOUT_TAX_RATE_BPS = '0';
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
    await Promise.all([Category.init(), CheckoutSession.init(), Coupon.init(), CouponCustomerUsage.init(), CouponRedemption.init(), Order.init(), Payment.init(), PaymentWebhookEvent.init(), Product.init()]);
    category = await Category.create({ name: 'Payment coupon category', slug: `payment-coupon-category-${randomBytes(5).toString('hex')}` });
    owned.categories.push(category._id);
    process.stdout.write(`Using isolated MongoDB test database: ${databaseName}\n`);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (owned.webhookEvents.length) await PaymentWebhookEvent.deleteMany({ providerEventId: { $in: owned.webhookEvents } });
      if (owned.orders.length) { await Payment.deleteMany({ order: { $in: owned.orders } }); await Order.deleteMany({ _id: { $in: owned.orders } }); }
      if (owned.coupons.length) { await CouponRedemption.deleteMany({ coupon: { $in: owned.coupons } }); await CouponCustomerUsage.deleteMany({ coupon: { $in: owned.coupons } }); await Coupon.deleteMany({ _id: { $in: owned.coupons } }); }
      if (owned.sessions.length) await CheckoutSession.deleteMany({ _id: { $in: owned.sessions } });
      if (owned.products.length) await Product.deleteMany({ _id: { $in: owned.products } });
      if (owned.categories.length) await Category.deleteMany({ _id: { $in: owned.categories } });
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    if (oldEnv.shipping === undefined) delete process.env.SHIPPING_CHARGE_INR; else process.env.SHIPPING_CHARGE_INR = oldEnv.shipping;
    if (oldEnv.tax === undefined) delete process.env.CHECKOUT_TAX_RATE_BPS; else process.env.CHECKOUT_TAX_RATE_BPS = oldEnv.tax;
    if (oldEnv.webhook === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET; else process.env.RAZORPAY_WEBHOOK_SECRET = oldEnv.webhook;
  });

  it('redeems on successful capture exactly once, including duplicate verification', async () => {
    const f = await fixture(); const gateway = await initialize(f); const id = `pay_${randomUUID()}`;
    const result = await markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: id, amount: gateway.amount, currency: 'INR' });
    assert.equal(result.order.status, 'confirmed');
    assert.equal((await CouponRedemption.findById(f.redemption._id)).state, 'redeemed');
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 1 });
    const duplicate = await markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: id, amount: gateway.amount, currency: 'INR' });
    assert.equal(duplicate.duplicate, true);
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 1 });
  });

  it('deduplicates duplicate capture webhooks without double-counting redemption', async () => {
    const f = await fixture(); const gateway = await initialize(f); const id = `pay_${randomUUID()}`;
    const event = webhookFor(gateway.providerOrderId, id, gateway.amount);
    const first = await processRazorpayWebhook(event); const duplicate = await processRazorpayWebhook(event);
    assert.equal(first.duplicate, false); assert.equal(duplicate.duplicate, true);
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 1 });
  });

  it('keeps capacity reserved across a failed attempt and payment retry, then redeems once', async () => {
    const f = await fixture(); const first = await initialize(f);
    await markFailed(first.providerOrderId, `pay_${randomUUID()}`, { code: 'PAYMENT_FAILED' });
    assert.equal((await CouponRedemption.findById(f.redemption._id)).state, 'reserved');
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 1, redeemedCount: 0 });
    const second = await initialize(f);
    assert.notEqual(second.providerOrderId, first.providerOrderId);
    assert.equal(await CouponRedemption.countDocuments({ order: f.order._id }), 1);
    const retryPaymentId = `pay_retry_${randomUUID()}`;
    await verifyProviderPayment({ orderNumber: f.order.orderNumber, orderAccessToken: f.auth, providerOrderId: second.providerOrderId, providerPaymentId: retryPaymentId, signature: createHmac('sha256', paymentSecret).update(`${second.providerOrderId}|${retryPaymentId}`).digest('hex') }, paymentFactory(second.providerOrderId, retryPaymentId, 'captured'));
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 1 });
  });

  it('expires coupon capacity with stock exactly once and repairs drifted counters safely', async () => {
    const f = await fixture();
    await Coupon.updateOne({ _id: f.coupon._id }, { $set: { reservedCount: 0 } });
    const session = await mongoose.startSession();
    try { await session.withTransaction(() => reconcileCouponUsageCounters(f.coupon._id, { session })); }
    finally { await session.endSession(); }
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 1, redeemedCount: 0 });
    const expiredAt = new Date(Date.now() - 1000);
    await Order.updateOne({ _id: f.order._id }, { $set: { reservationExpiresAt: expiredAt } });
    await CouponRedemption.updateOne({ _id: f.redemption._id }, { $set: { reservationExpiresAt: expiredAt } });
    const results = await Promise.all([releaseExpiredOrderReservation(f.order._id), releaseExpiredOrderReservation(f.order._id)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal((await CouponRedemption.findById(f.redemption._id)).state, 'expired');
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 0 });
    const product = await Product.findById(f.product._id);
    assert.equal(product.stock, 8); assert.equal(product.reservedStock, 0);
  });

  it('reconciles verified-customer counters from reservation records', async () => {
    const f = await fixture();
    const verifiedCustomer = new mongoose.Types.ObjectId();
    await CouponRedemption.updateOne({ _id: f.redemption._id }, { $set: { verifiedCustomer } });
    await CouponCustomerUsage.create({ coupon: f.coupon._id, customer: verifiedCustomer, reservedCount: 9, redeemedCount: 4 });
    const session = await mongoose.startSession();
    try { await session.withTransaction(() => reconcileCouponUsageCounters(f.coupon._id, { session })); }
    finally { await session.endSession(); }
    const usage = await CouponCustomerUsage.findOne({ coupon: f.coupon._id, customer: verifiedCustomer }).lean();
    assert.equal(usage.reservedCount, 1);
    assert.equal(usage.redeemedCount, 0);
  });

  it('preserves late-capture refund_pending after expiry without redeeming or recommitting stock', async () => {
    const f = await fixture(); const gateway = await initialize(f);
    const expiredAt = new Date(Date.now() - 1000);
    await Order.updateOne({ _id: f.order._id }, { $set: { reservationExpiresAt: expiredAt } });
    await CouponRedemption.updateOne({ _id: f.redemption._id }, { $set: { reservationExpiresAt: expiredAt } });
    assert.equal(await releaseExpiredOrderReservation(f.order._id), true);
    const result = await markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: `pay_${randomUUID()}`, amount: gateway.amount, currency: 'INR' });
    assert.equal(result.order.paymentOutcome, 'refund_pending');
    assert.equal((await Order.findById(f.order._id)).status, 'refund_pending');
    assert.equal((await CouponRedemption.findById(f.redemption._id)).state, 'expired');
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 0 });
    const product = await Product.findById(f.product._id);
    assert.equal(product.stock, 8); assert.equal(product.reservedStock, 0);
  });

  it('serializes a capture-versus-expiry race with one stock and coupon transition', async () => {
    const f = await fixture(); const gateway = await initialize(f);
    const expiredAt = new Date(Date.now() - 1000);
    await Order.updateOne({ _id: f.order._id }, { $set: { reservationExpiresAt: expiredAt } });
    await CouponRedemption.updateOne({ _id: f.redemption._id }, { $set: { reservationExpiresAt: expiredAt } });
    const outcomes = await Promise.allSettled([
      releaseExpiredOrderReservation(f.order._id),
      markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: `pay_${randomUUID()}`, amount: gateway.amount, currency: 'INR' }),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 2);
    assert.equal((await CouponRedemption.findById(f.redemption._id)).state, 'expired');
    assert.deepEqual(await counterSnapshot(f.coupon._id), { reservedCount: 0, redeemedCount: 0 });
    assert.equal((await Product.findById(f.product._id)).reservedStock, 0);
    assert.equal((await Order.findById(f.order._id)).status, 'refund_pending');
  });

  it('rolls stock commitment back when coupon redemption cannot transition', async () => {
    const f = await fixture(); const gateway = await initialize(f);
    await CouponRedemption.updateOne({ _id: f.redemption._id }, { $set: { state: 'released' } });
    await Coupon.updateOne({ _id: f.coupon._id }, { $set: { reservedCount: 0 } });
    await assert.rejects(markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: `pay_${randomUUID()}`, amount: gateway.amount, currency: 'INR' }), (error) => error.code === 'COUPON_RESERVATION_CONFLICT');
    const product = await Product.findById(f.product._id);
    assert.equal(product.stock, 8); assert.equal(product.reservedStock, 2);
    assert.equal((await Order.findById(f.order._id)).status, 'pending_payment');
    assert.equal((await Payment.findOne({ providerOrderId: gateway.providerOrderId })).status, 'initiated');
  });

  it('keeps coupon-free payment capture behavior compatible', async () => {
    const f = await fixture({ withCoupon: false }); const gateway = await initialize(f);
    const result = await markCaptured({ providerOrderId: gateway.providerOrderId, providerPaymentId: `pay_${randomUUID()}`, amount: gateway.amount, currency: 'INR' });
    assert.equal(result.order.paymentOutcome, 'confirmed');
    assert.equal((await Order.findById(f.order._id)).couponReservation, undefined);
    const product = await Product.findById(f.product._id);
    assert.equal(product.stock, 6); assert.equal(product.reservedStock, 0);
  });
});
