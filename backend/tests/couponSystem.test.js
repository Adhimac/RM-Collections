import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Coupon from '../models/Coupon.js';
import CouponRedemption from '../models/CouponRedemption.js';
import Product from '../models/Product.js';
import adminRoutes from '../routes/adminRoutes.js';
import { calculateCouponDiscount, CouponError } from '../services/couponService.js';
import { AdminCouponError, createAdminCoupon } from '../services/adminCouponService.js';

const productA = new mongoose.Types.ObjectId();
const productB = new mongoose.Types.ObjectId();
const base = {
  code: '  rose10 ', discountType: 'percentage', discountValue: 10,
  applicableTo: 'entire_store', applicableProducts: [], minimumOrderValue: 0,
  startAt: new Date('2026-01-01T00:00:00Z'), expiresAt: new Date('2027-01-01T00:00:00Z'),
  isActive: true, reservedCount: 0, redeemedCount: 0,
};
const lines = [
  { productId: productA.toString(), unitPrice: 100, quantity: 2 },
  { productId: productB.toString(), unitPrice: 50, quantity: 1 },
];
const calculate = (overrides = {}, options = {}) => calculateCouponDiscount({ ...base, ...overrides }, lines, { now: new Date('2026-06-01T00:00:00Z'), ...options });

describe('coupon model and eligibility calculations', () => {
  it('normalizes codes and validates model requirements', () => {
    const coupon = new Coupon(base);
    assert.equal(coupon.code, 'ROSE10');
    assert.equal(coupon.validateSync(), undefined);
    assert.equal(Coupon.schema.indexes().some(([keys, options]) => keys.code === 1 && options.unique), true);
  });

  it('rejects invalid discount, date window, and selected-product configuration', () => {
    assert.ok(new Coupon({ ...base, discountValue: 101 }).validateSync());
    assert.ok(new Coupon({ ...base, startAt: new Date('invalid') }).validateSync());
    assert.ok(new Coupon({ ...base, applicableTo: 'selected_products' }).validateSync());
    assert.ok(new Coupon({ ...base, discountType: 'fixed', maximumDiscountAmount: 10 }).validateSync());
  });

  it('calculates percentage discounts in INR minor units and applies a cap', () => {
    assert.deepEqual(calculate().discountAmount, 25);
    assert.equal(calculate({ discountValue: 20, maximumDiscountAmount: 12.34 }).discountAmount, 12.34);
  });

  it('calculates fixed discounts without exceeding eligible subtotal', () => {
    assert.equal(calculate({ discountType: 'fixed', discountValue: 500 }).discountAmount, 250);
  });

  it('limits selected-product discounts to eligible item lines', () => {
    const result = calculate({ applicableTo: 'selected_products', applicableProducts: [productA], discountValue: 50 });
    assert.equal(result.eligibleSubtotal, 200);
    assert.equal(result.discountAmount, 100);
  });

  it('checks minimum against eligible merchandise and excludes shipping', () => {
    assert.throws(() => calculate({ applicableTo: 'selected_products', applicableProducts: [productB], minimumOrderValue: 60 }), (error) => error instanceof CouponError && error.code === 'COUPON_MINIMUM_NOT_MET');
  });

  it('enforces inclusive start and exclusive expiry boundaries', () => {
    assert.equal(calculate({}, { now: base.startAt }).discountAmount, 25);
    assert.throws(() => calculate({}, { now: base.expiresAt }), (error) => error.code === 'COUPON_EXPIRED');
  });

  it('rejects inactive coupons and coupons at their global usage limit', () => {
    assert.throws(() => calculate({ isActive: false }), (error) => error.code === 'COUPON_INACTIVE');
    assert.throws(() => calculate({ totalUsageLimit: 2, reservedCount: 1, redeemedCount: 1 }), (error) => error.code === 'COUPON_USAGE_LIMIT_REACHED');
  });

  it('does not accept guest phone or email as per-customer identity', () => {
    assert.throws(() => calculate({ perCustomerUsageLimit: 1 }, { mobileNumber: '+919876543210', email: 'guest@example.test' }), (error) => error.code === 'VERIFIED_CUSTOMER_REQUIRED');
  });

  it('rejects invalid product references in authoritative cart lines', () => {
    assert.throws(() => calculateCouponDiscount(base, [{ productId: 'not-an-id', unitPrice: 10, quantity: 1 }]), (error) => error.code === 'INVALID_ORDER_LINES');
  });

  it('indexes a unique coupon and checkout key for idempotent redemption records', () => {
    assert.equal(CouponRedemption.schema.indexes().some(([keys, options]) => keys.coupon === 1 && keys.checkoutKey === 1 && options.unique), true);
    assert.equal(CouponRedemption.schema.indexes().some(([keys, options]) => keys.coupon === 1 && keys.checkoutSession === 1 && options.unique), true);
    assert.equal(Coupon.schema.path('reservedCount') !== undefined, true);
    assert.equal(Coupon.schema.path('redeemedCount') !== undefined, true);
  });

  it('validates admin coupon creation, normalizes codes, and reports duplicate codes', async () => {
    const original = { create: Coupon.create, countDocuments: Product.countDocuments };
    try {
      Product.countDocuments = async () => 0;
      Coupon.create = async (data) => ({ ...data, _id: new mongoose.Types.ObjectId(), toObject() { return { ...this, _id: this._id }; } });
      const { reservedCount, redeemedCount, ...createFields } = base;
      const makeBody = (extra = {}) => ({ ...createFields, code: ' rose10 ', applicableProducts: [], startAt: base.startAt.toISOString(), expiresAt: base.expiresAt.toISOString(), ...extra });
      const coupon = await createAdminCoupon(makeBody());
      assert.equal(coupon.code, 'ROSE10');
      await assert.rejects(() => createAdminCoupon(makeBody({ discountValue: -1 })), AdminCouponError);
      Coupon.create = async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); };
      await assert.rejects(() => createAdminCoupon(makeBody()), (error) => error.code === 11000);
    } finally { Coupon.create = original.create; Product.countDocuments = original.countDocuments; }
  });

  it('rejects missing product references when creating selected-product coupons', async () => {
    const original = Product.countDocuments;
    try {
      Product.countDocuments = async () => 0;
      const { reservedCount, redeemedCount, ...createFields } = base;
      await assert.rejects(() => createAdminCoupon({ ...createFields, applicableTo: 'selected_products', applicableProducts: [productA.toString()], startAt: base.startAt.toISOString(), expiresAt: base.expiresAt.toISOString() }), (error) => error.code === 'INVALID_PRODUCT_ID');
    } finally { Product.countDocuments = original; }
  });
});

let server;
let baseUrl;
before(async () => {
  const app = express(); app.use(express.json()); app.use('/api/admin', adminRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); });
describe('coupon admin authentication', () => {
  it('requires authentication on coupon list and mutation APIs', async () => {
    for (const [path, method] of [['/api/admin/coupons', 'GET'], ['/api/admin/coupons', 'POST'], [`/api/admin/coupons/${productA}`, 'GET'], [`/api/admin/coupons/${productA}`, 'PATCH'], [`/api/admin/coupons/${productA}/status`, 'PATCH']]) {
      const response = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, 'AUTHENTICATION_REQUIRED');
    }
  });
});
