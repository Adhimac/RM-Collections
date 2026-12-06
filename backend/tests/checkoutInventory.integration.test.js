import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.js';
import Product from '../models/Product.js';
import {
  hashCheckoutAuthorization,
  issueCheckoutAuthorization,
} from '../services/checkoutAuthorizationService.js';
import { createPendingOrder } from '../services/orderService.js';
import {
  createProviderOrder,
  markCaptured,
  markFailed,
  processRazorpayWebhook,
  releaseExpiredOrderReservation,
  verifyProviderPayment,
} from '../services/paymentService.js';

const testUri = process.env.CHECKOUT_TEST_MONGO_URI;
const webhookSecret = 'checkout-integration-webhook-secret';
const paymentSecret = 'checkout-integration-payment-secret';
const owned = { categories: [], products: [], sessions: [], orders: [], eventIds: [] };
const previousEnvironment = {
  shipping: process.env.SHIPPING_CHARGE_INR,
  tax: process.env.CHECKOUT_TAX_RATE_BPS,
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
};
let databaseName;

function validateTestUri(value) {
  if (!value) throw new Error('CHECKOUT_TEST_MONGO_URI is required for this integration suite.');
  const uri = new URL(value);
  databaseName = decodeURIComponent(uri.pathname.slice(1));
  if (
    uri.protocol !== 'mongodb:' ||
    !['127.0.0.1', 'localhost'].includes(uri.hostname) ||
    uri.port !== '27017' ||
    uri.username ||
    uri.password ||
    !/^rose_mariya_checkout_it_[a-z0-9_]+$/.test(databaseName) ||
    uri.searchParams.get('replicaSet') !== 'rs0'
  )
    throw new Error(
      'Refusing checkout integration tests unless URI targets a credential-free local rs0 test database.'
    );
  return value;
}

function makeGatewayFactory() {
  return () => ({
    keyId: 'rzp_test_mock_integration',
    keySecret: paymentSecret,
    client: {
      orders: {
        create: async ({ amount, currency }) => ({
          id: `order_test_${randomUUID().replaceAll('-', '')}`,
          amount,
          currency,
          status: 'created',
        }),
      },
    },
  });
}

function makePaymentGateway(providerOrderId, paymentId, status) {
  return () => ({
    keyId: 'rzp_test_mock_integration',
    keySecret: paymentSecret,
    client: {
      payments: {
        fetch: async () => {
          const payment = await Payment.findOne({ providerOrderId });
          return {
            id: paymentId,
            order_id: providerOrderId,
            amount: payment.amount,
            currency: 'INR',
            status,
          };
        },
      },
    },
  });
}

function paymentSignature(providerOrderId, paymentId) {
  return createHmac('sha256', paymentSecret)
    .update(`${providerOrderId}|${paymentId}`)
    .digest('hex');
}

async function createFixture({ quantity = 2, stock = 8, price = 50 } = {}) {
  const suffix = randomBytes(8).toString('hex');
  const category = await Category.create({
    name: `Integration ${suffix}`,
    slug: `integration-${suffix}`,
  });
  owned.categories.push(category._id);
  const product = await Product.create({
    sku: `IT-${suffix}`,
    slug: `integration-product-${suffix}`,
    name: 'Integration product',
    description: 'Local integration-test product only',
    price,
    category: category._id,
    stock,
  });
  owned.products.push(product._id);
  const authorization = await issueCheckoutAuthorization({
    name: 'Integration Guest',
    mobileNumber: '+919876543210',
    deliveryAddress: {
      houseNameOrAddress: '1 Integration Road',
      locality: 'Test Market',
      city: 'Kochi',
      district: 'Ernakulam',
      state: 'Kerala',
      pinCode: '682001',
      countryCode: 'IN',
    },
  });
  const checkoutAuthorization = authorization.checkoutAuthorization;
  const checkoutSession = await CheckoutSession.findOne({
    tokenHash: hashCheckoutAuthorization(checkoutAuthorization),
  }).select('+tokenHash');
  owned.sessions.push(checkoutSession._id);
  const result = await createPendingOrder({
    checkoutAuthorization,
    items: [{ productId: product._id.toString(), quantity }],
  });
  const orderId = new mongoose.Types.ObjectId(result.order.id);
  owned.orders.push(orderId);
  const order = await Order.findById(orderId);
  return { checkoutAuthorization, productId: product._id, order, quantity };
}

async function initializePayment(fixture) {
  return createProviderOrder(
    {
      orderNumber: fixture.order.orderNumber,
      orderAccessToken: fixture.checkoutAuthorization,
    },
    makeGatewayFactory()
  );
}

async function productInventory(productId) {
  const product = await Product.findById(productId).lean();
  return { stock: product.stock, reservedStock: product.reservedStock };
}

const integrationDescribe = testUri ? describe : describe.skip;

integrationDescribe('database-backed checkout and inventory lifecycle', { concurrency: false }, () => {
before(async () => {
  const uri = validateTestUri(testUri);
  const adminUri = 'mongodb://127.0.0.1:27017/admin?directConnection=true';
  await mongoose.connect(adminUri, { serverSelectionTimeoutMS: 5000 });
  const admin = mongoose.connection.db.admin();
  const hello = await admin.command({ hello: 1 });
  assert.equal(hello.setName, 'rs0', 'MongoDB must be the local rs0 replica set.');
  assert.equal(hello.isWritablePrimary, true, 'MongoDB must have a writable primary.');
  const databases = await admin.listDatabases({ nameOnly: true });
  assert.equal(
    databases.databases.some((database) => database.name === databaseName),
    false,
    'Refusing to write to a test database that already exists.'
  );
  await mongoose.disconnect();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  process.env.SHIPPING_CHARGE_INR = '0';
  process.env.CHECKOUT_TAX_RATE_BPS = '0';
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  await Promise.all([
    Category.init(),
    CheckoutSession.init(),
    Order.init(),
    Payment.init(),
    PaymentWebhookEvent.init(),
    Product.init(),
  ]);
  process.stdout.write(`Using isolated MongoDB test database: ${databaseName}\n`);
});

after(async () => {
  if (mongoose.connection.readyState === 1) {
    if (owned.eventIds.length)
      await PaymentWebhookEvent.deleteMany({ providerEventId: { $in: owned.eventIds } });
    if (owned.orders.length) {
      await Payment.deleteMany({ order: { $in: owned.orders } });
      await Order.deleteMany({ _id: { $in: owned.orders } });
    }
    if (owned.sessions.length) await CheckoutSession.deleteMany({ _id: { $in: owned.sessions } });
    if (owned.products.length) await Product.deleteMany({ _id: { $in: owned.products } });
    if (owned.categories.length) await Category.deleteMany({ _id: { $in: owned.categories } });
    await mongoose.disconnect();
  }
  if (previousEnvironment.shipping === undefined) delete process.env.SHIPPING_CHARGE_INR;
  else process.env.SHIPPING_CHARGE_INR = previousEnvironment.shipping;
  if (previousEnvironment.tax === undefined) delete process.env.CHECKOUT_TAX_RATE_BPS;
  else process.env.CHECKOUT_TAX_RATE_BPS = previousEnvironment.tax;
  if (previousEnvironment.webhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
  else process.env.RAZORPAY_WEBHOOK_SECRET = previousEnvironment.webhookSecret;
});

  it('commits reserved stock and marks the order/payment paid after a successful capture', async () => {
    const fixture = await createFixture();
    const initialized = await initializePayment(fixture);
    const paymentId = `pay_test_${randomUUID().replaceAll('-', '')}`;
    const result = await markCaptured({
      providerOrderId: initialized.providerOrderId,
      providerPaymentId: paymentId,
      amount: initialized.amount,
      currency: 'INR',
    });
    const order = await Order.findById(fixture.order._id);
    const payment = await Payment.findOne({ providerOrderId: initialized.providerOrderId });
    assert.equal(order.status, 'confirmed');
    assert.equal(order.paymentStatus, 'paid');
    assert.equal(payment.status, 'paid');
    assert.equal(result.order.paymentOutcome, 'confirmed');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 6, reservedStock: 0 });
  });

  it('does not deduct stock a second time for duplicate successful capture', async () => {
    const fixture = await createFixture();
    const initialized = await initializePayment(fixture);
    const captured = {
      providerOrderId: initialized.providerOrderId,
      providerPaymentId: `pay_test_${randomUUID().replaceAll('-', '')}`,
      amount: initialized.amount,
      currency: 'INR',
    };
    await markCaptured(captured);
    const duplicate = await markCaptured(captured);
    assert.equal(duplicate.duplicate, true);
    assert.equal((await Order.findById(fixture.order._id)).status, 'confirmed');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 6, reservedStock: 0 });
  });

  it('keeps payment retry available after a failed attempt without committing stock', async () => {
    const fixture = await createFixture();
    const first = await initializePayment(fixture);
    await markFailed(first.providerOrderId, `pay_test_${randomUUID().replaceAll('-', '')}`, {
      code: 'PAYMENT_FAILED',
    });
    const orderAfterFailure = await Order.findById(fixture.order._id);
    const failedAttempt = await Payment.findOne({ providerOrderId: first.providerOrderId });
    assert.equal(orderAfterFailure.status, 'pending_payment');
    assert.equal(orderAfterFailure.paymentStatus, 'pending');
    assert.equal(failedAttempt.status, 'failed');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 8, reservedStock: 2 });

    const second = await initializePayment(fixture);
    assert.notEqual(second.providerOrderId, first.providerOrderId);
    assert.equal(await Payment.countDocuments({ order: fixture.order._id }), 2);
  });

  it('releases an expired reservation once and rejects further payment initialization', async () => {
    const fixture = await createFixture();
    await Order.updateOne(
      { _id: fixture.order._id },
      { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } }
    );
    const released = await Promise.all([
      releaseExpiredOrderReservation(fixture.order._id),
      releaseExpiredOrderReservation(fixture.order._id),
    ]);
    assert.equal(released.filter(Boolean).length, 1);
    const order = await Order.findById(fixture.order._id);
    assert.equal(order.status, 'payment_failed');
    assert.equal(order.paymentStatus, 'failed');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 8, reservedStock: 0 });
    await assert.rejects(
      initializePayment(fixture),
      (error) => error.code === 'ORDER_PAYMENT_UNAVAILABLE'
    );
  });

  it('routes a capture after reservation expiry to refund_pending without committing stock', async () => {
    const fixture = await createFixture();
    const initialized = await initializePayment(fixture);
    await Order.updateOne(
      { _id: fixture.order._id },
      { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } }
    );
    const result = await markCaptured({
      providerOrderId: initialized.providerOrderId,
      providerPaymentId: `pay_test_${randomUUID().replaceAll('-', '')}`,
      amount: initialized.amount,
      currency: 'INR',
    });
    const order = await Order.findById(fixture.order._id);
    assert.equal(order.status, 'refund_pending');
    assert.equal(order.paymentStatus, 'paid');
    assert.equal(result.order.paymentOutcome, 'refund_pending');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 8, reservedStock: 0 });
  });

  it('reconciles provider-captured, pending, and failed payment states', async () => {
    const capturedFixture = await createFixture();
    const capturedOrder = await initializePayment(capturedFixture);
    const capturedId = `pay_test_${randomUUID().replaceAll('-', '')}`;
    const capturedResult = await verifyProviderPayment(
      {
        orderNumber: capturedFixture.order.orderNumber,
        orderAccessToken: capturedFixture.checkoutAuthorization,
        providerOrderId: capturedOrder.providerOrderId,
        providerPaymentId: capturedId,
        signature: paymentSignature(capturedOrder.providerOrderId, capturedId),
      },
      makePaymentGateway(capturedOrder.providerOrderId, capturedId, 'captured')
    );
    assert.equal(capturedResult.verified, true);
    assert.equal((await Order.findById(capturedFixture.order._id)).status, 'confirmed');
    assert.deepEqual(await productInventory(capturedFixture.productId), { stock: 6, reservedStock: 0 });

    const pendingFixture = await createFixture();
    const pendingOrder = await initializePayment(pendingFixture);
    const pendingId = `pay_test_${randomUUID().replaceAll('-', '')}`;
    const pendingResult = await verifyProviderPayment(
      {
        orderNumber: pendingFixture.order.orderNumber,
        orderAccessToken: pendingFixture.checkoutAuthorization,
        providerOrderId: pendingOrder.providerOrderId,
        providerPaymentId: pendingId,
        signature: paymentSignature(pendingOrder.providerOrderId, pendingId),
      },
      makePaymentGateway(pendingOrder.providerOrderId, pendingId, 'authorized')
    );
    assert.equal(pendingResult.pendingCapture, true);
    assert.equal(pendingResult.order.paymentOutcome, 'pending');
    assert.equal((await Order.findById(pendingFixture.order._id)).status, 'pending_payment');
    assert.deepEqual(await productInventory(pendingFixture.productId), { stock: 8, reservedStock: 2 });

    const failedFixture = await createFixture();
    const failedOrder = await initializePayment(failedFixture);
    const failedId = `pay_test_${randomUUID().replaceAll('-', '')}`;
    const failedResult = await verifyProviderPayment(
      {
        orderNumber: failedFixture.order.orderNumber,
        orderAccessToken: failedFixture.checkoutAuthorization,
        providerOrderId: failedOrder.providerOrderId,
        providerPaymentId: failedId,
        signature: paymentSignature(failedOrder.providerOrderId, failedId),
      },
      makePaymentGateway(failedOrder.providerOrderId, failedId, 'failed')
    );
    assert.equal(failedResult.order.paymentOutcome, 'awaiting_payment');
    assert.equal((await Order.findById(failedFixture.order._id)).status, 'pending_payment');
    assert.deepEqual(await productInventory(failedFixture.productId), { stock: 8, reservedStock: 2 });
    assert.notEqual((await initializePayment(failedFixture)).providerOrderId, failedOrder.providerOrderId);
  });

  it('serializes two concurrent capture webhook events without double-committing stock', async () => {
    const fixture = await createFixture();
    const initialized = await initializePayment(fixture);
    const paymentId = `pay_test_${randomUUID().replaceAll('-', '')}`;
    const payment = await Payment.findOne({ providerOrderId: initialized.providerOrderId });
    const rawBody = Buffer.from(JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: initialized.providerOrderId,
            amount: payment.amount,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    }));
    const signature = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const eventIds = [randomUUID(), randomUUID()].map((value) => `evt_${value}`);
    owned.eventIds.push(...eventIds);
    const results = await Promise.all(
      eventIds.map((eventId) => processRazorpayWebhook({ rawBody, signature, eventId }))
    );
    assert.equal(results.length, 2);
    assert.equal((await Order.findById(fixture.order._id)).status, 'confirmed');
    assert.deepEqual(await productInventory(fixture.productId), { stock: 6, reservedStock: 0 });
    assert.equal(await PaymentWebhookEvent.countDocuments({ providerEventId: { $in: eventIds }, status: 'processed' }), 2);
  });
});
