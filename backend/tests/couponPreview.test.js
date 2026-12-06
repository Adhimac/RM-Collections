import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Coupon from '../models/Coupon.js';
import CouponRedemption from '../models/CouponRedemption.js';
import Product from '../models/Product.js';
import checkoutRoutes from '../routes/checkoutRoutes.js';
import { hashCheckoutAuthorization } from '../services/checkoutAuthorizationService.js';
import { assertCheckoutAuthorizationUsable } from '../services/orderService.js';

const token = 'p'.repeat(43);
const productA = new mongoose.Types.ObjectId();
const productB = new mongoose.Types.ObjectId();
const variantProductId = new mongoose.Types.ObjectId();
const categoryId = new mongoose.Types.ObjectId();
const guestSession = {
  _id: new mongoose.Types.ObjectId(),
  tokenHash: hashCheckoutAuthorization(token),
  expiresAt: new Date(Date.now() + 60_000),
  consumedAt: null,
  order: null,
};
const products = new Map([
  [productA.toString(), {
    _id: productA, category: categoryId, status: 'active', name: 'Rose dress', sku: 'ROSE-1',
    images: [], variants: [], sizes: [], colours: [], price: 100, stock: 10, reservedStock: 1,
  }],
  [productB.toString(), {
    _id: productB, category: categoryId, status: 'active', name: 'Silk scarf', sku: 'SCARF-1',
    images: [], variants: [], sizes: [], colours: [], price: 50, stock: 10, reservedStock: 0,
  }],
  [variantProductId.toString(), {
    _id: variantProductId, category: categoryId, status: 'active', name: 'Variant blouse', sku: 'BLOUSE',
    images: [], sizes: [], colours: [], price: 200, stock: undefined, reservedStock: 0,
    variants: [{ sku: 'BLOUSE-M-RED', size: 'M', colour: 'Red', stock: 5, reservedStock: 4 }],
  }],
]);

let coupon;
let server;
let baseUrl;
let original;
let redemptionCreateCalls;

const newCoupon = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(), code: 'SAVE10', description: '',
  discountType: 'percentage', discountValue: 10, applicableTo: 'entire_store',
  applicableProducts: [], minimumOrderValue: 0, startAt: new Date(Date.now() - 60_000),
  expiresAt: new Date(Date.now() + 60_000), reservedCount: 0, redeemedCount: 0,
  isActive: true, ...overrides,
});
const body = (overrides = {}) => ({
  checkoutAuthorization: token,
  code: coupon.code.toLowerCase(),
  items: [{ productId: productA.toString(), quantity: 1 }],
  ...overrides,
});

async function post(payload, { origin = 'http://localhost:5173' } = {}) {
  return fetch(`${baseUrl}/coupons/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(payload),
  });
}

before(async () => {
  original = {
    startSession: mongoose.startSession,
    checkoutFindOne: CheckoutSession.findOne,
    productFindOne: Product.findOne,
    categoryExists: Category.exists,
    couponFindOne: Coupon.findOne,
    redemptionCreate: CouponRedemption.create,
    shipping: process.env.SHIPPING_CHARGE_INR,
    tax: process.env.CHECKOUT_TAX_RATE_BPS,
  };
  mongoose.startSession = async () => ({
    async withTransaction(callback) { return callback(this); },
    async endSession() {},
  });
  CheckoutSession.findOne = (filter) => ({ session: async () => filter.tokenHash === guestSession.tokenHash ? guestSession : null });
  Product.findOne = (filter) => ({ session: async () => products.get(String(filter._id)) ?? null });
  Category.exists = (filter) => ({ session: async () => String(filter._id) === String(categoryId) ? { _id: categoryId } : null });
  Coupon.findOne = (filter) => ({ session: async () => coupon?.code === filter.code ? coupon : null });
  redemptionCreateCalls = 0;
  CouponRedemption.create = async (...args) => { redemptionCreateCalls += 1; return original.redemptionCreate(...args); };
  process.env.SHIPPING_CHARGE_INR = '10';
  process.env.CHECKOUT_TAX_RATE_BPS = '500';
  const app = express();
  app.use(express.json());
  app.use('/api/checkout', checkoutRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/checkout`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  mongoose.startSession = original.startSession;
  CheckoutSession.findOne = original.checkoutFindOne;
  Product.findOne = original.productFindOne;
  Category.exists = original.categoryExists;
  Coupon.findOne = original.couponFindOne;
  CouponRedemption.create = original.redemptionCreate;
  if (original.shipping === undefined) delete process.env.SHIPPING_CHARGE_INR;
  else process.env.SHIPPING_CHARGE_INR = original.shipping;
  if (original.tax === undefined) delete process.env.CHECKOUT_TAX_RATE_BPS;
  else process.env.CHECKOUT_TAX_RATE_BPS = original.tax;
});

describe('public guest checkout coupon preview API', () => {
  beforeEach(() => { coupon = newCoupon(); });

  it('previews a valid percentage coupon with shipping and tax unchanged by the discount', async () => {
    const response = await post(body());
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual({
      success: result.success, valid: result.valid, couponCode: result.couponCode,
      subtotal: result.subtotal, discountAmount: result.discountAmount,
      shippingCharge: result.shippingCharge, taxAmount: result.taxAmount,
      payableAmount: result.payableAmount, currency: result.currency,
    }, {
      success: true, valid: true, couponCode: 'SAVE10', subtotal: 100,
      discountAmount: 10, shippingCharge: 10, taxAmount: 5,
      payableAmount: 105, currency: 'INR',
    });
    assert.equal(result.message, 'Coupon applied to this cart.');
  });

  it('previews fixed discounts and caps discounts at eligible merchandise', async () => {
    coupon = newCoupon({ discountType: 'fixed', discountValue: 150 });
    const response = await post(body());
    const result = await response.json();
    assert.equal(result.discountAmount, 100);
    assert.equal(result.payableAmount, 15);
  });

  it('supports whole-store and selected-product coupons', async () => {
    const all = await (await post(body({ items: [
      { productId: productA.toString(), quantity: 1 },
      { productId: productB.toString(), quantity: 1 },
    ] }))).json();
    assert.equal(all.discountAmount, 15);
    coupon = newCoupon({ applicableTo: 'selected_products', applicableProducts: [productA] });
    const selected = await (await post(body({ items: [
      { productId: productA.toString(), quantity: 1 },
      { productId: productB.toString(), quantity: 1 },
    ] }))).json();
    assert.equal(selected.discountAmount, 10);
    assert.equal(selected.subtotal, 150);
    coupon = newCoupon({ applicableTo: 'selected_products', applicableProducts: [productB] });
    const noMatch = await post(body());
    assert.equal(noMatch.status, 409);
    assert.equal((await noMatch.json()).error.code, 'COUPON_NOT_APPLICABLE');
  });

  it('rejects carts below minimum order value', async () => {
    coupon = newCoupon({ minimumOrderValue: 100.01 });
    const response = await post(body());
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'COUPON_MINIMUM_NOT_MET');
  });

  it('applies a percentage maximum discount cap', async () => {
    coupon = newCoupon({ discountValue: 50, maximumDiscountAmount: 5 });
    const result = await (await post(body())).json();
    assert.equal(result.discountAmount, 5);
  });

  it('rejects coupons that have expired or have not started', async () => {
    coupon = newCoupon({ expiresAt: new Date(Date.now() - 1) });
    let response = await post(body());
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'COUPON_EXPIRED');
    coupon = newCoupon({ startAt: new Date(Date.now() + 60_000) });
    response = await post(body());
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'COUPON_NOT_STARTED');
  });

  it('rejects inactive and globally exhausted coupons', async () => {
    coupon = newCoupon({ isActive: false });
    let response = await post(body());
    assert.equal((await response.json()).error.code, 'COUPON_INACTIVE');
    coupon = newCoupon({ totalUsageLimit: 2, reservedCount: 1, redeemedCount: 1 });
    response = await post(body());
    assert.equal((await response.json()).error.code, 'COUPON_USAGE_LIMIT_REACHED');
  });

  it('rejects per-customer coupons for guests without verified identity', async () => {
    coupon = newCoupon({ perCustomerUsageLimit: 1 });
    const response = await post(body());
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'VERIFIED_CUSTOMER_REQUIRED');
  });

  it('rejects invalid product IDs, quantities, and variants', async () => {
    let response = await post(body({ items: [{ productId: 'invalid', quantity: 1 }] }));
    assert.equal((await response.json()).error.code, 'INVALID_PRODUCT_ID');
    response = await post(body({ items: [{ productId: productA.toString(), quantity: 0 }] }));
    assert.equal((await response.json()).error.code, 'INVALID_QUANTITY');
    response = await post(body({ items: [{ productId: variantProductId.toString(), quantity: 1, variantSku: 'WRONG' }] }));
    assert.equal((await response.json()).error.code, 'INVALID_VARIANT');
    response = await post(body({ items: [{ productId: variantProductId.toString(), quantity: 2, variantSku: 'BLOUSE-M-RED' }] }));
    assert.equal((await response.json()).error.code, 'INSUFFICIENT_STOCK');
  });

  it('rejects client prices and totals instead of treating them as authoritative', async () => {
    let response = await post(body({ items: [{ productId: productA.toString(), quantity: 1, price: 0.01 }] }));
    assert.equal((await response.json()).error.code, 'INVALID_ITEMS');
    response = await post({ ...body(), payableAmount: 0.01 });
    assert.equal((await response.json()).error.code, 'INVALID_REQUEST');
  });

  it('rejects untrusted origins and malformed authorization or coupon codes', async () => {
    let response = await post(body(), { origin: 'https://attacker.example' });
    assert.equal(response.status, 403);
    response = await post(body({ checkoutAuthorization: 'invalid' }));
    assert.equal((await response.json()).error.code, 'CHECKOUT_AUTHORIZATION_REQUIRED');
    response = await post(body({ code: 'bad code' }));
    assert.equal((await response.json()).error.code, 'INVALID_COUPON_CODE');
  });

  it('does not create reservations, mutate counters, or consume checkout authorization', async () => {
    const beforeCounts = [coupon.reservedCount, coupon.redeemedCount];
    const first = await post(body());
    const second = await post(body());
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(redemptionCreateCalls, 0);
    assert.deepEqual([coupon.reservedCount, coupon.redeemedCount], beforeCounts);
    assert.equal(guestSession.consumedAt, null);
    assert.doesNotThrow(() => assertCheckoutAuthorizationUsable(guestSession));
    const result = await first.json();
    assert.equal(JSON.stringify(result).includes(token), false);
  });
});
