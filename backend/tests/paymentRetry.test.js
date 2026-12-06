import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import Product from '../models/Product.js';
import {
  createProviderOrder,
  markCaptured,
  markFailed,
  PaymentError,
} from '../services/paymentService.js';
import { getPaymentOutcome } from '../services/orderService.js';

const original = {};
const orderId = new mongoose.Types.ObjectId();
const paymentId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();
const accessToken = 'b'.repeat(43);
const orderNumber = 'RM20261201ABCDEF012345';
const now = new Date();

function makeOrder(overrides = {}) {
  return {
    _id: orderId,
    orderNumber,
    customerSnapshot: { name: 'Guest', mobileNumber: '+919876543210' },
    deliveryAddress: {
      houseNameOrAddress: '1 Market Road',
      locality: 'Market',
      city: 'Kochi',
      district: 'Ernakulam',
      state: 'Kerala',
      pinCode: '682001',
      countryCode: 'IN',
    },
    items: [{
      product: productId,
      productName: 'Test dress',
      sku: 'TEST-DRESS',
      image: '',
      selectedSize: '',
      selectedColour: '',
      quantity: 1,
      unitPrice: 100,
      variantSku: '',
    }],
    subtotal: 100,
    discountAmount: 0,
    shippingCharge: 0,
    taxAmount: 0,
    payableAmount: 100,
    currency: 'INR',
    paymentStatus: 'initiated',
    status: 'pending_payment',
    payment: paymentId,
    reservationExpiresAt: new Date(Date.now() + 60_000),
    orderAccessTokenExpiresAt: new Date(Date.now() + 60_000),
    createdAt: now,
    updatedAt: now,
    async save() {},
    ...overrides,
  };
}

function makePayment(overrides = {}) {
  return {
    _id: paymentId,
    order: orderId,
    providerOrderId: 'order_test_123',
    providerPaymentId: undefined,
    amount: 10_000,
    currency: 'INR',
    status: 'initiated',
    async save() {},
    ...overrides,
  };
}

function installPaymentLookup(order, payment) {
  original.startSession = mongoose.startSession;
  original.paymentFindOne = Payment.findOne;
  original.orderFindById = Order.findById;
  mongoose.startSession = async () => ({
    async withTransaction(callback) { return callback(); },
    async endSession() {},
  });
  Payment.findOne = () => ({ session: async () => payment });
  Order.findById = () => ({ session: async () => order });
}

afterEach(() => {
  if (original.startSession) mongoose.startSession = original.startSession;
  if (original.paymentFindOne) Payment.findOne = original.paymentFindOne;
  if (original.paymentFindById) Payment.findById = original.paymentFindById;
  if (original.paymentCreate) Payment.create = original.paymentCreate;
  if (original.orderFindOne) Order.findOne = original.orderFindOne;
  if (original.orderFindById) Order.findById = original.orderFindById;
  if (original.orderFindOneAndUpdate) Order.findOneAndUpdate = original.orderFindOneAndUpdate;
  if (original.productUpdateOne) Product.updateOne = original.productUpdateOne;
});

describe('safe Razorpay payment retries', () => {
  it('keeps the valid reservation after a failed attempt so the order can be retried', async () => {
    const order = makeOrder();
    const payment = makePayment();
    installPaymentLookup(order, payment);
    let releasedStock = false;
    original.productUpdateOne = Product.updateOne;
    Product.updateOne = async () => { releasedStock = true; return { modifiedCount: 1 }; };

    const result = await markFailed(payment.providerOrderId, null, { code: 'PAYMENT_FAILED' });
    assert.equal(payment.status, 'failed');
    assert.equal(order.status, 'pending_payment');
    assert.equal(order.paymentStatus, 'pending');
    assert.equal(order.paymentOutcome, undefined);
    assert.equal(result.order.paymentOutcome, 'awaiting_payment');
    assert.equal(releasedStock, false);
  });

  it('rejects payment initialization once the order is confirmed', async () => {
    const confirmedOrder = makeOrder({ status: 'confirmed', paymentStatus: 'paid' });
    original.orderFindOne = Order.findOne;
    Order.findOne = () => ({ select: async () => confirmedOrder });
    await assert.rejects(
      createProviderOrder({ orderNumber, orderAccessToken: accessToken }, () => {
        throw new Error('Gateway must not be initialized');
      }),
      (error) => error.code === 'ORDER_PAYMENT_UNAVAILABLE'
    );
  });

  it('rejects inconsistent or legacy failed payment states', async () => {
    const failedOrder = makeOrder({ paymentStatus: 'failed' });
    original.orderFindOne = Order.findOne;
    Order.findOne = () => ({ select: async () => failedOrder });
    await assert.rejects(
      createProviderOrder({ orderNumber, orderAccessToken: accessToken }),
      (error) => error.code === 'ORDER_PAYMENT_UNAVAILABLE'
    );
  });

  it('allows only one concurrent payment initialization lock holder', async () => {
    const priorFailedPayment = makePayment({ status: 'failed' });
    const order = makeOrder({ payment: paymentId, paymentStatus: 'pending' });
    const paymentRecords = new Map();
    paymentRecords.set(paymentId.toString(), priorFailedPayment);
    let lockToken = null;
    let providerOrderCalls = 0;
    let providerStarted;
    const providerStartedPromise = new Promise((resolve) => { providerStarted = resolve; });
    let continueProvider;
    const providerRelease = new Promise((resolve) => { continueProvider = resolve; });
    original.orderFindOne = Order.findOne;
    original.orderFindById = Order.findById;
    original.orderFindOneAndUpdate = Order.findOneAndUpdate;
    original.paymentFindById = Payment.findById;
    original.paymentCreate = Payment.create;
    original.startSession = mongoose.startSession;
    Order.findOne = (filter) => {
      if (filter.paymentInitializationToken) {
        return { session: async () => (filter.paymentInitializationToken === lockToken ? order : null) };
      }
      return { select: async () => order };
    };
    Order.findById = async () => order;
    Order.findOneAndUpdate = async (_filter, update) => {
      if (lockToken) return null;
      lockToken = update.$set.paymentInitializationToken;
      order.paymentInitializationToken = lockToken;
      return order;
    };
    Payment.findById = async (id) => paymentRecords.get(id.toString()) ?? null;
    Payment.create = async ([values]) => {
      const payment = { ...values, _id: new mongoose.Types.ObjectId() };
      paymentRecords.set(payment._id.toString(), payment);
      return [payment];
    };
    mongoose.startSession = async () => ({
      async withTransaction(callback) { return callback(); },
      async endSession() {},
    });
    const gatewayFactory = () => ({
      keyId: 'test-key-id',
      client: {
        orders: {
          async create() {
            providerOrderCalls += 1;
            providerStarted();
            await providerRelease;
            return { id: 'order_test_123', amount: 10_000, currency: 'INR', status: 'created' };
          },
        },
      },
    });

    const first = createProviderOrder({ orderNumber, orderAccessToken: accessToken }, gatewayFactory);
    await providerStartedPromise;
    await assert.rejects(
      createProviderOrder({ orderNumber, orderAccessToken: accessToken }, gatewayFactory),
      (error) => error instanceof PaymentError && error.code === 'PAYMENT_INITIALIZATION_IN_PROGRESS'
    );
    continueProvider();
    const result = await first;
    assert.equal(providerOrderCalls, 1);
    assert.equal(paymentRecords.size, 2);
    assert.equal(priorFailedPayment.status, 'failed');
    assert.equal(order.payment.toString(), [...paymentRecords.keys()][1]);
    assert.equal(order.paymentStatus, 'initiated');
    assert.equal(result.providerOrderId, 'order_test_123');
  });

  it('moves a captured payment after reservation expiry to refund_pending', async () => {
    const order = makeOrder({ reservationExpiresAt: new Date(Date.now() - 1) });
    const payment = makePayment();
    installPaymentLookup(order, payment);
    original.productUpdateOne = Product.updateOne;
    Product.updateOne = async () => ({ modifiedCount: 1 });

    const result = await markCaptured({
      providerOrderId: payment.providerOrderId,
      providerPaymentId: 'pay_test_123',
      amount: payment.amount,
      currency: 'INR',
    });
    assert.equal(order.status, 'refund_pending');
    assert.equal(order.paymentStatus, 'paid');
    assert.equal(payment.status, 'paid');
    assert.equal(result.order.paymentOutcome, 'refund_pending');
  });

  it('treats repeated capture processing as a duplicate without committing stock twice', async () => {
    const order = makeOrder({ status: 'confirmed', paymentStatus: 'paid' });
    const payment = makePayment({ status: 'paid', providerPaymentId: 'pay_test_123' });
    installPaymentLookup(order, payment);
    let inventoryWrites = 0;
    original.productUpdateOne = Product.updateOne;
    Product.updateOne = async () => { inventoryWrites += 1; return { modifiedCount: 1 }; };

    const result = await markCaptured({
      providerOrderId: payment.providerOrderId,
      providerPaymentId: 'pay_test_123',
      amount: payment.amount,
      currency: 'INR',
    });
    assert.equal(result.duplicate, true);
    assert.equal(inventoryWrites, 0);
  });

  it('does not treat a failed legacy order as payable', () => {
    assert.equal(
      getPaymentOutcome({
        status: 'payment_failed',
        paymentStatus: 'failed',
        reservationExpiresAt: new Date(Date.now() + 60_000),
      }),
      'failed'
    );
  });
});
