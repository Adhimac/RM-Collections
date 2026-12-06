import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { hashCheckoutAuthorization } from '../services/checkoutAuthorizationService.js';
import { createPendingOrder, OrderError } from '../services/orderService.js';
import { createSingleFlightGate } from '../../frontend/src/services/singleFlight.js';

const token = 'a'.repeat(43);
const productId = new mongoose.Types.ObjectId();
const categoryId = new mongoose.Types.ObjectId();
const original = {};
let checkoutSession;
let storedOrders;
let stockReservations;
let orderCreateCount;
let transactionTail;

function createTransactionSession() {
  return {
    async withTransaction(callback) {
      const previous = transactionTail;
      let release;
      transactionTail = new Promise((resolve) => { release = resolve; });
      await previous;
      try {
        return await callback();
      } finally {
        release();
      }
    },
    async endSession() {},
  };
}

function installOrderMocks() {
  original.startSession = mongoose.startSession;
  original.sessionFind = CheckoutSession.findOne;
  original.orderFindById = Order.findById;
  original.orderCreate = Order.create;
  original.productFind = Product.findOne;
  original.productReserve = Product.findOneAndUpdate;
  original.categoryExists = Category.exists;
  original.shipping = process.env.SHIPPING_CHARGE_INR;
  original.tax = process.env.CHECKOUT_TAX_RATE_BPS;

  mongoose.startSession = async () => createTransactionSession();
  CheckoutSession.findOne = () => ({
    select() { return this; },
    session: async () => checkoutSession,
  });
  Order.findById = (id) => ({
    session: async () => storedOrders.get(id.toString()) ?? null,
  });
  Order.create = async ([values]) => {
    orderCreateCount += 1;
    const order = {
      ...values,
      _id: new mongoose.Types.ObjectId(),
      orderNumber: `RM20261201${String(orderCreateCount).padStart(12, '0')}`,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    storedOrders.set(order._id.toString(), order);
    return [order];
  };
  Product.findOne = () => ({ session: async () => ({
    _id: productId,
    category: categoryId,
    status: 'active',
    name: 'Test dress',
    sku: 'TEST-DRESS',
    images: [],
    variants: [],
    sizes: [],
    colours: [],
    price: 100,
  }) });
  Product.findOneAndUpdate = async () => {
    stockReservations += 1;
    return { _id: productId };
  };
  Category.exists = () => ({ session: async () => ({ _id: categoryId }) });
  process.env.SHIPPING_CHARGE_INR = '0';
  process.env.CHECKOUT_TAX_RATE_BPS = '0';
}

function checkoutItems(quantity = 1) {
  return [{ productId: productId.toString(), quantity }];
}

beforeEach(() => {
  checkoutSession = {
    _id: new mongoose.Types.ObjectId(),
    tokenHash: hashCheckoutAuthorization(token),
    expiresAt: new Date(Date.now() + 60_000),
    consumedAt: null,
    order: null,
    guestDetails: {
      name: 'Guest',
      mobileNumber: '+919876543210',
      deliveryAddress: {
        houseNameOrAddress: '1 Market Road',
        locality: 'Market',
        city: 'Kochi',
        district: 'Ernakulam',
        state: 'Kerala',
        pinCode: '682001',
        countryCode: 'IN',
      },
    },
    async save() {},
  };
  storedOrders = new Map();
  stockReservations = 0;
  orderCreateCount = 0;
  transactionTail = Promise.resolve();
  installOrderMocks();
});

afterEach(() => {
  mongoose.startSession = original.startSession;
  CheckoutSession.findOne = original.sessionFind;
  Order.findById = original.orderFindById;
  Order.create = original.orderCreate;
  Product.findOne = original.productFind;
  Product.findOneAndUpdate = original.productReserve;
  Category.exists = original.categoryExists;
  if (original.shipping === undefined) delete process.env.SHIPPING_CHARGE_INR;
  else process.env.SHIPPING_CHARGE_INR = original.shipping;
  if (original.tax === undefined) delete process.env.CHECKOUT_TAX_RATE_BPS;
  else process.env.CHECKOUT_TAX_RATE_BPS = original.tax;
});

describe('checkout authorization idempotency', () => {
  it('blocks a double submit at the frontend gate', () => {
    const gate = createSingleFlightGate();
    assert.equal(gate.tryAcquire(), true);
    assert.equal(gate.tryAcquire(), false);
    gate.release();
    assert.equal(gate.tryAcquire(), true);
  });

  it('serializes concurrent order creation to one order and one inventory reservation', async () => {
    const input = { checkoutAuthorization: token, items: checkoutItems() };
    const [first, second] = await Promise.all([
      createPendingOrder(input),
      createPendingOrder(input),
    ]);
    assert.equal(orderCreateCount, 1);
    assert.equal(stockReservations, 1);
    assert.equal(first.order.orderNumber, second.order.orderNumber);
    assert.deepEqual([first.replayed, second.replayed].sort(), [false, true]);
  });

  it('recovers the same order after a lost response without reserving stock again', async () => {
    const input = { checkoutAuthorization: token, items: checkoutItems() };
    const originalResult = await createPendingOrder(input);
    const recovered = await createPendingOrder(input);
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.order.orderNumber, originalResult.order.orderNumber);
    assert.equal(stockReservations, 1);
  });

  it('recovers a pre-fingerprint consumed authorization from the stored order snapshot', async () => {
    const input = { checkoutAuthorization: token, items: checkoutItems() };
    const originalResult = await createPendingOrder(input);
    checkoutSession.orderRequestFingerprint = null;
    const recovered = await createPendingOrder(input);
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.order.orderNumber, originalResult.order.orderNumber);
    assert.equal(typeof checkoutSession.orderRequestFingerprint, 'string');
    assert.equal(stockReservations, 1);
  });

  it('rejects different items when the same authorization is reused', async () => {
    await createPendingOrder({ checkoutAuthorization: token, items: checkoutItems(1) });
    await assert.rejects(
      createPendingOrder({ checkoutAuthorization: token, items: checkoutItems(2) }),
      (error) => error instanceof OrderError && error.code === 'IDEMPOTENCY_KEY_REUSED'
    );
    assert.equal(orderCreateCount, 1);
    assert.equal(stockReservations, 1);
  });

  it('never accepts client prices while creating or replaying an order', async () => {
    await assert.rejects(
      createPendingOrder({
        checkoutAuthorization: token,
        items: [{ ...checkoutItems()[0], price: 1 }],
      }),
      (error) => error instanceof OrderError && error.code === 'INVALID_ITEMS'
    );
    assert.equal(stockReservations, 0);
  });
});
