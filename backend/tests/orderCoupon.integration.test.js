import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Coupon from '../models/Coupon.js';
import CouponCustomerUsage from '../models/CouponCustomerUsage.js';
import CouponRedemption from '../models/CouponRedemption.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { hashCheckoutAuthorization, issueCheckoutAuthorization } from '../services/checkoutAuthorizationService.js';
import { createPendingOrder } from '../services/orderService.js';

const configuredUri = process.env.ORDER_COUPON_TEST_MONGO_URI;
const suite = configuredUri ? describe : describe.skip;
const owned = { categories: [], products: [], sessions: [], coupons: [], orders: [] };
let databaseName;
let category;
const priorShipping = process.env.SHIPPING_CHARGE_INR;
const priorTax = process.env.CHECKOUT_TAX_RATE_BPS;

function isolatedUri(value) {
  const uri = new URL(value);
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.port !== '27017' || uri.username || uri.password || uri.searchParams.get('replicaSet') !== 'rs0')
    throw new Error('Order coupon integration tests require a credential-free local MongoDB rs0 replica set on port 27017.');
  databaseName = `rose_mariya_order_coupon_it_${Date.now()}_${process.pid}`;
  uri.pathname = `/${databaseName}`;
  return uri.toString();
}

async function guestAuthorization() {
  const { checkoutAuthorization } = await issueCheckoutAuthorization({
    name: 'Integration Guest', mobileNumber: '+919876543210',
    deliveryAddress: { houseNameOrAddress: '1 Test Road', locality: 'Test Market', city: 'Kochi', district: 'Ernakulam', state: 'Kerala', pinCode: '682001', countryCode: 'IN' },
  });
  const session = await CheckoutSession.findOne({ tokenHash: hashCheckoutAuthorization(checkoutAuthorization) }).select('+tokenHash');
  owned.sessions.push(session._id);
  return checkoutAuthorization;
}

async function product({ price = 100, stock = 20 } = {}) {
  const suffix = randomBytes(7).toString('hex');
  const doc = await Product.create({ sku: `CP-${suffix}`, slug: `coupon-product-${suffix}`, name: 'Coupon test product', description: 'Isolated integration fixture', price, category: category._id, stock });
  owned.products.push(doc._id);
  return doc;
}

async function coupon(overrides = {}) {
  const suffix = randomBytes(6).toString('hex').toUpperCase();
  const doc = await Coupon.create({ code: `IT${suffix}`, discountType: 'percentage', discountValue: 10, applicableTo: 'entire_store', applicableProducts: [], minimumOrderValue: 0, startAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 3_600_000), ...overrides });
  owned.coupons.push(doc._id);
  return doc;
}

async function order(auth, item, couponCode) {
  const items = (Array.isArray(item) ? item : [item]).map((entry) => ({ productId: entry._id.toString(), quantity: 1 }));
  return createPendingOrder({ checkoutAuthorization: auth, items, ...(couponCode ? { couponCode } : {}) });
}

suite('order coupon integration on isolated MongoDB replica set', { concurrency: false }, () => {
  before(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27017/admin?directConnection=true', { serverSelectionTimeoutMS: 5000 });
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    assert.equal(hello.setName, 'rs0');
    assert.equal(hello.isWritablePrimary, true);
    const uri = isolatedUri(configuredUri);
    const databases = await admin.listDatabases({ nameOnly: true });
    assert.equal(databases.databases.some((db) => db.name === databaseName), false, 'Refusing to write to an existing test database.');
    await mongoose.disconnect();
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    process.env.SHIPPING_CHARGE_INR = '10';
    process.env.CHECKOUT_TAX_RATE_BPS = '0';
    await Promise.all([Category.init(), CheckoutSession.init(), Coupon.init(), CouponCustomerUsage.init(), CouponRedemption.init(), Order.init(), Product.init()]);
    category = await Category.create({ name: 'Coupon test category', slug: `coupon-category-${randomBytes(5).toString('hex')}` });
    owned.categories.push(category._id);
    process.stdout.write(`Using isolated MongoDB test database: ${databaseName}\n`);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (owned.orders.length) await Order.deleteMany({ _id: { $in: owned.orders } });
      if (owned.coupons.length) {
        await CouponRedemption.deleteMany({ coupon: { $in: owned.coupons } });
        await CouponCustomerUsage.deleteMany({ coupon: { $in: owned.coupons } });
        await Coupon.deleteMany({ _id: { $in: owned.coupons } });
      }
      if (owned.sessions.length) await CheckoutSession.deleteMany({ _id: { $in: owned.sessions } });
      if (owned.products.length) await Product.deleteMany({ _id: { $in: owned.products } });
      if (owned.categories.length) await Category.deleteMany({ _id: { $in: owned.categories } });
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    if (priorShipping === undefined) delete process.env.SHIPPING_CHARGE_INR; else process.env.SHIPPING_CHARGE_INR = priorShipping;
    if (priorTax === undefined) delete process.env.CHECKOUT_TAX_RATE_BPS; else process.env.CHECKOUT_TAX_RATE_BPS = priorTax;
  });

  it('creates a valid coupon order with authoritative totals and shipping excluded from discount', async () => {
    const p = await product({ price: 100 });
    const c = await coupon({ discountValue: 20, applicableTo: 'selected_products', applicableProducts: [p._id] });
    const auth = await guestAuthorization();
    const result = await order(auth, p, c.code.toLowerCase());
    const saved = await Order.findById(result.order.id);
    const redemption = await CouponRedemption.findOne({ order: saved._id });
    assert.equal(saved.subtotal, 100);
    assert.equal(saved.discountAmount, 20);
    assert.equal(saved.shippingCharge, 10);
    assert.equal(saved.payableAmount, 90);
    assert.equal(saved.couponSnapshot.code, c.code);
    assert.equal(String(saved.couponReservation), String(redemption._id));
    assert.equal(result.order.coupon.code, c.code);
    assert.equal(result.order.coupon.reservationId, String(redemption._id));
    assert.equal(redemption.appliedDiscountAmount, 20);
    assert.equal(redemption.state, 'reserved');
    assert.equal((await Product.findById(p._id)).reservedStock, 1);
    assert.equal((await Coupon.findById(c._id)).reservedCount, 1);
    owned.orders.push(saved._id);
  });

  it('keeps the existing no-coupon order flow and response fields compatible', async () => {
    const p = await product();
    const auth = await guestAuthorization();
    const result = await order(auth, p);
    const saved = await Order.findById(result.order.id);
    assert.equal(saved.discountAmount, 0);
    assert.equal(saved.couponSnapshot, undefined);
    assert.equal(saved.couponReservation, undefined);
    assert.equal(result.order.payableAmount, 110);
    assert.equal('coupon' in result.order, false);
    owned.orders.push(saved._id);
  });

  it('discounts only eligible selected-product lines in a mixed cart', async () => {
    const eligible = await product({ price: 100 }); const excluded = await product({ price: 50 });
    const c = await coupon({ discountValue: 25, applicableTo: 'selected_products', applicableProducts: [eligible._id] });
    const auth = await guestAuthorization();
    const result = await order(auth, [eligible, excluded], c.code);
    assert.equal(result.order.subtotal, 150);
    assert.equal(result.order.discountAmount, 25);
    assert.equal(result.order.payableAmount, 135);
    owned.orders.push(new mongoose.Types.ObjectId(result.order.id));
  });

  it('rejects invalid and expired coupons without reserving stock or coupon capacity', async () => {
    const p = await product();
    const auth = await guestAuthorization();
    await assert.rejects(order(auth, p, 'NO_SUCH_CODE'), (error) => error.code === 'COUPON_NOT_FOUND');
    const expired = await coupon({ expiresAt: new Date(Date.now() - 1000) });
    await assert.rejects(order(auth, p, expired.code), (error) => error.code === 'COUPON_EXPIRED');
    assert.equal((await Product.findById(p._id)).reservedStock, 0);
    assert.equal((await Coupon.findById(expired._id)).reservedCount, 0);
  });

  it('rejects a selected-product coupon when no cart line is eligible', async () => {
    const p = await product();
    const other = await product();
    const c = await coupon({ applicableTo: 'selected_products', applicableProducts: [other._id] });
    const auth = await guestAuthorization();
    await assert.rejects(order(auth, p, c.code), (error) => error.code === 'COUPON_NOT_APPLICABLE');
    assert.equal((await Product.findById(p._id)).reservedStock, 0);
  });

  it('rolls stock, coupon capacity, order, and authorization back together when final authorization save fails', async () => {
    const p = await product();
    const c = await coupon();
    const auth = await guestAuthorization();
    const original = CheckoutSession.prototype.save;
    CheckoutSession.prototype.save = async function (...args) {
      if (this.tokenHash === hashCheckoutAuthorization(auth)) throw new Error('injected final save failure');
      return original.apply(this, args);
    };
    try { await assert.rejects(order(auth, p, c.code), /injected final save failure/); }
    finally { CheckoutSession.prototype.save = original; }
    const currentSession = await CheckoutSession.findOne({ tokenHash: hashCheckoutAuthorization(auth) });
    assert.equal(await Order.countDocuments({ checkoutSession: currentSession._id }), 0);
    assert.equal(await CouponRedemption.countDocuments({ coupon: c._id }), 0);
    assert.equal((await Coupon.findById(c._id)).reservedCount, 0);
    assert.equal((await Product.findById(p._id)).reservedStock, 0);
    assert.equal(currentSession.consumedAt, null);
  });

  it('enforces a global limit for concurrent order creation', async () => {
    const c = await coupon({ totalUsageLimit: 1 });
    const p1 = await product(); const p2 = await product();
    const auth1 = await guestAuthorization(); const auth2 = await guestAuthorization();
    const results = await Promise.allSettled([order(auth1, p1, c.code), order(auth2, p2, c.code)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    const savedCoupon = await Coupon.findById(c._id);
    assert.equal(savedCoupon.reservedCount, 1);
    assert.equal(await CouponRedemption.countDocuments({ coupon: c._id }), 1);
    for (const result of results) if (result.status === 'fulfilled') owned.orders.push(new mongoose.Types.ObjectId(result.value.order.id));
    assert.equal((await Product.findById(p1._id)).reservedStock + (await Product.findById(p2._id)).reservedStock, 1);
  });

  it('reuses one reservation for same-key retries and rejects a changed coupon on the same authorization', async () => {
    const p = await product(); const c = await coupon(); const other = await coupon(); const auth = await guestAuthorization();
    const first = await order(auth, p, c.code);
    const retry = await order(auth, p, c.code);
    assert.equal(retry.replayed, true);
    assert.equal(retry.order.id, first.order.id);
    assert.equal(await CouponRedemption.countDocuments({ coupon: c._id }), 1);
    assert.equal((await Coupon.findById(c._id)).reservedCount, 1);
    await assert.rejects(order(auth, p, other.code), (error) => error.code === 'IDEMPOTENCY_KEY_REUSED');
    await assert.rejects(createPendingOrder({ checkoutAuthorization: auth, couponCode: c.code, items: [{ productId: p._id.toString(), quantity: 2 }] }), (error) => error.code === 'IDEMPOTENCY_KEY_REUSED');
    assert.equal((await Coupon.findById(other._id)).reservedCount, 0);
    owned.orders.push(new mongoose.Types.ObjectId(first.order.id));
  });
});
