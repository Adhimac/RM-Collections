import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Coupon from '../models/Coupon.js';
import CouponCustomerUsage from '../models/CouponCustomerUsage.js';
import CouponRedemption from '../models/CouponRedemption.js';
import Product from '../models/Product.js';
import { expireCouponReservationsForOrder, redeemCouponUsage, releaseCouponUsage, reserveCouponUsage, reverseCouponUsage } from '../services/couponService.js';
import { AdminCouponError, updateAdminCoupon } from '../services/adminCouponService.js';

const configuredUri = process.env.COUPON_TEST_MONGO_URI || process.env.CHECKOUT_TEST_MONGO_URI;
const suite = configuredUri ? describe : describe.skip;
let databaseName;
let ownedDatabase = false;
let testCoupon;
const testIds = [];

function isolatedUri(uriValue) {
  const uri = new URL(uriValue);
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.port !== '27017' || uri.username || uri.password || uri.searchParams.get('replicaSet') !== 'rs0')
    throw new Error('Coupon integration tests require a credential-free local MongoDB rs0 replica set on port 27017.');
  databaseName = `rose_mariya_coupon_it_${Date.now()}_${process.pid}`;
  uri.pathname = `/${databaseName}`;
  return uri.toString();
}

async function inTransaction(callback) {
  const session = await mongoose.startSession();
  try { return await session.withTransaction(() => callback(session)); }
  finally { await session.endSession(); }
}

async function makeCoupon(overrides = {}) {
  return Coupon.create({
    code: `IT${Date.now()}${Math.floor(Math.random() * 1e6)}`,
    discountType: 'fixed', discountValue: 10, applicableTo: 'entire_store',
    applicableProducts: [], minimumOrderValue: 0,
    startAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 3_600_000),
    ...overrides,
  });
}

async function makeProduct() {
  const suffix = new mongoose.Types.ObjectId().toString();
  return Product.create({
    sku: `CUP-${suffix}`,
    slug: `coupon-update-${suffix}`,
    name: 'Coupon update test product',
    description: 'Isolated coupon update fixture.',
    price: 100,
    category: new mongoose.Types.ObjectId(),
    stock: 10,
  });
}

function reservationArgs(overrides = {}) {
  const checkoutSessionId = new mongoose.Types.ObjectId();
  testIds.push(checkoutSessionId);
  return {
    couponId: testCoupon._id,
    checkoutSessionId,
    checkoutKey: String(checkoutSessionId),
    reservationExpiresAt: new Date(Date.now() + 60_000),
    discountAmount: 10,
    ...overrides,
  };
}

suite('coupon reservation lifecycle on isolated MongoDB replica set', { concurrency: false }, () => {
  before(async () => {
    const adminUri = 'mongodb://127.0.0.1:27017/admin?directConnection=true';
    await mongoose.connect(adminUri, { serverSelectionTimeoutMS: 5000 });
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    assert.equal(hello.setName, 'rs0');
    assert.equal(hello.isWritablePrimary, true);
    const uri = isolatedUri(configuredUri);
    const databases = await admin.listDatabases({ nameOnly: true });
    assert.equal(databases.databases.some((db) => db.name === databaseName), false, 'Refusing to write to an existing test database.');
    await mongoose.disconnect();
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    ownedDatabase = true;
    await Promise.all([Coupon.init(), CouponRedemption.init(), CouponCustomerUsage.init(), Product.init()]);
  });
  after(async () => {
    if (mongoose.connection.readyState === 1 && ownedDatabase) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('creates one reservation, replays it sequentially, and rolls back atomically on transaction failure', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 3 });
    const args = reservationArgs();
    await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    const replay = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    assert.equal(replay.replayed, true);
    assert.equal(await CouponRedemption.countDocuments({ coupon: testCoupon._id }), 1);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 1);

    const rollbackArgs = reservationArgs();
    await assert.rejects(inTransaction(async (session) => {
      await reserveCouponUsage(rollbackArgs.couponId, { ...rollbackArgs, session });
      throw new Error('force transaction rollback');
    }), /force transaction rollback/);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 1);
    assert.equal(await CouponRedemption.countDocuments({ checkoutSession: rollbackArgs.checkoutSessionId }), 0);
  });

  it('serializes concurrent duplicate checkout requests without double reservation', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 5 });
    const args = reservationArgs();
    const results = await Promise.all([
      inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session })),
      inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session })),
    ]);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 1);
    assert.equal(await CouponRedemption.countDocuments({ coupon: testCoupon._id }), 1);
    assert.equal(results.filter((result) => result.replayed).length, 1);
  });

  it('enforces global capacity under concurrent requests and imposes no limit when absent', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 1 });
    const attempts = [reservationArgs(), reservationArgs()];
    const outcomes = await Promise.all(attempts.map((args) => inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session })).then(() => true, () => false)));
    assert.equal(outcomes.filter(Boolean).length, 1);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 1);

    testCoupon = await makeCoupon();
    const noLimit = await Promise.all([reservationArgs(), reservationArgs(), reservationArgs()].map((args) => inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }))));
    assert.equal(noLimit.length, 3);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 3);
  });

  it('expires abandoned order reservations and makes capacity available exactly once', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 1 });
    const orderId = new mongoose.Types.ObjectId();
    const args = reservationArgs({ orderId, reservationExpiresAt: new Date(Date.now() - 1000) });
    const reserved = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, reservationExpiresAt: new Date(Date.now() + 60_000), session }));
    await CouponRedemption.updateOne({ _id: reserved.redemption._id }, { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } });
    const expired = await inTransaction((session) => expireCouponReservationsForOrder(orderId, { session }));
    assert.equal(expired.length, 1);
    const replay = await CouponRedemption.findById(reserved.redemption._id);
    assert.equal(replay.state, 'expired');
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 0);
    const replacement = reservationArgs();
    await inTransaction((session) => reserveCouponUsage(replacement.couponId, { ...replacement, session }));
    await assert.rejects(inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, reservationExpiresAt: new Date(Date.now() + 60_000), session })), (error) => error.code === 'COUPON_RESERVATION_TERMINAL');
  });

  it('redeems and reverses once; payment-attempt retries reuse the same order reservation', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 1 });
    const args = reservationArgs();
    const reserved = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    // A payment retry has no coupon operation: the same reservation remains attached to the order key.
    assert.equal((await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }))).redemption.id, reserved.redemption.id);
    const redeemed = await inTransaction((session) => redeemCouponUsage(reserved.redemption._id, { session }));
    const duplicate = await inTransaction((session) => redeemCouponUsage(reserved.redemption._id, { session }));
    assert.equal(redeemed.changed, true);
    assert.equal(duplicate.changed, false);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.deepEqual([testCoupon.reservedCount, testCoupon.redeemedCount], [0, 1]);
    await inTransaction((session) => reverseCouponUsage(reserved.redemption._id, { session }));
    const reversedAgain = await inTransaction((session) => reverseCouponUsage(reserved.redemption._id, { session }));
    assert.equal(reversedAgain.changed, false);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.deepEqual([testCoupon.reservedCount, testCoupon.redeemedCount], [0, 0]);
  });

  it('enforces verified-customer limits atomically and rejects guests for limited coupons', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 5, perCustomerUsageLimit: 1 });
    const first = reservationArgs({ verifiedCustomerId: new mongoose.Types.ObjectId() });
    await inTransaction((session) => reserveCouponUsage(first.couponId, { ...first, session }));
    const sameKeyRetry = await inTransaction((session) => reserveCouponUsage(first.couponId, { ...first, session }));
    assert.equal(sameKeyRetry.replayed, true);
    const second = reservationArgs({ verifiedCustomerId: first.verifiedCustomerId });
    await assert.rejects(inTransaction((session) => reserveCouponUsage(second.couponId, { ...second, session })), (error) => error.code === 'CUSTOMER_COUPON_LIMIT_REACHED');
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 1, 'failed customer limit must not retain global capacity');
    const guest = reservationArgs({ mobileNumber: '+919876543210', email: 'unverified@example.test' });
    await assert.rejects(inTransaction((session) => reserveCouponUsage(guest.couponId, { ...guest, session })), (error) => error.code === 'VERIFIED_CUSTOMER_REQUIRED');
    const usage = await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer: first.verifiedCustomerId });
    assert.equal(usage.reservedCount, 1);
    assert.equal(usage.redeemedCount, 0);

    const rollbackCustomer = new mongoose.Types.ObjectId();
    const rollback = reservationArgs({ verifiedCustomerId: rollbackCustomer });
    await assert.rejects(inTransaction(async (session) => {
      await reserveCouponUsage(rollback.couponId, { ...rollback, session });
      throw new Error('rollback customer usage');
    }), /rollback customer usage/);
    assert.equal(await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer: rollbackCustomer }), null);
    const afterRollback = await Coupon.findById(testCoupon._id);
    assert.equal(afterRollback.reservedCount, 1, 'transaction rollback must restore global capacity');

    const concurrentCustomer = new mongoose.Types.ObjectId();
    const concurrentArgs = [
      reservationArgs({ verifiedCustomerId: concurrentCustomer }),
      reservationArgs({ verifiedCustomerId: concurrentCustomer }),
    ];
    const outcomes = await Promise.all(concurrentArgs.map((args) =>
      inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session })).then(() => true, (error) => {
        assert.equal(error.code, 'CUSTOMER_COUPON_LIMIT_REACHED');
        return false;
      })
    ));
    assert.equal(outcomes.filter(Boolean).length, 1);
    const concurrentUsage = await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer: concurrentCustomer });
    assert.equal(concurrentUsage.reservedCount, 1);
    assert.equal(concurrentUsage.redeemedCount, 0);
  });

  it('moves verified-customer counters through redemption, release, and reversal', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 4, perCustomerUsageLimit: 4 });
    const customer = new mongoose.Types.ObjectId();
    const first = reservationArgs({ verifiedCustomerId: customer });
    const reserved = await inTransaction((session) => reserveCouponUsage(first.couponId, { ...first, session }));
    await inTransaction((session) => redeemCouponUsage(reserved.redemption._id, { session }));
    let usage = await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer });
    assert.deepEqual([usage.reservedCount, usage.redeemedCount], [0, 1]);

    const second = reservationArgs({ verifiedCustomerId: customer });
    const another = await inTransaction((session) => reserveCouponUsage(second.couponId, { ...second, session }));
    await inTransaction((session) => releaseCouponUsage(another.redemption._id, { session, reason: 'test_release' }));
    usage = await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer });
    assert.deepEqual([usage.reservedCount, usage.redeemedCount], [0, 1]);
    await inTransaction((session) => reverseCouponUsage(reserved.redemption._id, { session }));
    usage = await CouponCustomerUsage.findOne({ coupon: testCoupon._id, customer });
    assert.deepEqual([usage.reservedCount, usage.redeemedCount], [0, 0]);
  });

  it('does not lower a per-customer limit below existing reservations', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 5, perCustomerUsageLimit: 3 });
    const customer = new mongoose.Types.ObjectId();
    for (let index = 0; index < 2; index += 1) {
      const args = reservationArgs({ verifiedCustomerId: customer });
      await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    }
    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { perCustomerUsageLimit: 1 }),
      (error) => error instanceof AdminCouponError && error.code === 'CUSTOMER_USAGE_LIMIT_BELOW_USAGE'
    );
    assert.equal((await Coupon.findById(testCoupon._id)).perCustomerUsageLimit, 3);
  });

  it('validates complete coupon state for partial edits and applicability changes', async () => {
    const firstProduct = await makeProduct();
    const secondProduct = await makeProduct();
    const startAt = new Date(Date.now() - 60_000);
    const expiresAt = new Date(Date.now() + 3_600_000);
    testCoupon = await makeCoupon({
      code: `EDIT${new mongoose.Types.ObjectId().toString()}`,
      discountType: 'percentage',
      discountValue: 10,
      maximumDiscountAmount: 20,
      applicableTo: 'selected_products',
      applicableProducts: [firstProduct._id],
      startAt,
      expiresAt,
      totalUsageLimit: 8,
      perCustomerUsageLimit: 4,
    });

    // A partial edit keeps the original selection, date window, and usage limits.
    let updated = await updateAdminCoupon(testCoupon._id.toString(), { description: 'Description changed.' });
    assert.deepEqual(updated.applicableProducts, [firstProduct._id.toString()]);
    assert.equal(updated.startAt.getTime(), startAt.getTime());
    assert.equal(updated.expiresAt.getTime(), expiresAt.getTime());
    assert.equal(updated.totalUsageLimit, 8);
    assert.equal(updated.perCustomerUsageLimit, 4);

    updated = await updateAdminCoupon(testCoupon._id.toString(), {
      expiresAt: new Date(Date.now() + 7_200_000).toISOString(),
    });
    updated = await updateAdminCoupon(testCoupon._id.toString(), { discountValue: 15 });
    assert.equal(updated.discountValue, 15);

    // Switching to fixed requires clearing the old percentage-only cap.
    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { discountType: 'fixed' }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_COUPON_DATA'
    );
    updated = await updateAdminCoupon(testCoupon._id.toString(), {
      discountType: 'fixed', discountValue: 12, maximumDiscountAmount: null,
    });
    assert.equal(updated.discountType, 'fixed');
    assert.equal(updated.maximumDiscountAmount, undefined);

    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { applicableTo: 'entire_store' }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_COUPON_DATA'
    );
    updated = await updateAdminCoupon(testCoupon._id.toString(), {
      applicableTo: 'entire_store', applicableProducts: [],
    });
    assert.equal(updated.applicableTo, 'entire_store');
    assert.deepEqual(updated.applicableProducts, []);

    updated = await updateAdminCoupon(testCoupon._id.toString(), {
      discountType: 'percentage', discountValue: 10,
      applicableTo: 'selected_products', applicableProducts: [secondProduct._id.toString()],
    });
    assert.deepEqual(updated.applicableProducts, [secondProduct._id.toString()]);
  });

  it('rejects invalid expiry windows and invalid selected-product state without changing the coupon', async () => {
    const product = await makeProduct();
    testCoupon = await makeCoupon({
      applicableTo: 'selected_products', applicableProducts: [product._id],
    });
    const originalExpiry = testCoupon.expiresAt;
    const originalProducts = [product._id.toString()];

    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { expiresAt: 'not-a-date' }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_COUPON_DATA'
    );
    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { expiresAt: new Date(Date.now() - 120_000).toISOString() }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_COUPON_DATA'
    );
    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { applicableProducts: [] }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_COUPON_DATA'
    );
    await assert.rejects(
      () => updateAdminCoupon(testCoupon._id.toString(), { applicableProducts: [new mongoose.Types.ObjectId().toString()] }),
      (error) => error instanceof AdminCouponError && error.code === 'INVALID_PRODUCT_ID'
    );

    const unchanged = await Coupon.findById(testCoupon._id);
    assert.equal(unchanged.expiresAt.getTime(), originalExpiry.getTime());
    assert.deepEqual(unchanged.applicableProducts.map(String), originalProducts);
  });

  it('snapshots reserved terms, permits deactivation, and rejects a lowered limit below allocated capacity', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 3 });
    const args = reservationArgs();
    const reserved = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    const secondArgs = reservationArgs();
    await inTransaction((session) => reserveCouponUsage(secondArgs.couponId, { ...secondArgs, session }));
    const revised = await updateAdminCoupon(testCoupon._id.toString(), { discountValue: 25 });
    assert.equal(revised.revision, testCoupon.revision + 1);
    assert.equal(revised.reservedCount, 2);
    assert.equal(reserved.redemption.couponTerms.discountValue, 10);
    await assert.rejects(() => updateAdminCoupon(testCoupon._id.toString(), { totalUsageLimit: 1 }), (error) => error instanceof AdminCouponError && error.code === 'USAGE_LIMIT_BELOW_USAGE');
    const deactivated = await Coupon.findByIdAndUpdate(testCoupon._id, { isActive: false }, { returnDocument: 'after' });
    assert.equal(deactivated.isActive, false);
    await inTransaction((session) => redeemCouponUsage(reserved.redemption._id, { session }));
    const fresh = reservationArgs();
    await assert.rejects(inTransaction((session) => reserveCouponUsage(fresh.couponId, { ...fresh, session })), (error) => error.code === 'COUPON_UNAVAILABLE');
  });

  it('releases a failed-before-payment reservation once', async () => {
    testCoupon = await makeCoupon({ totalUsageLimit: 2 });
    const args = reservationArgs();
    const reserved = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    // A failed payment attempt alone does not transition coupon state; order retry retains it.
    const retry = await inTransaction((session) => reserveCouponUsage(args.couponId, { ...args, session }));
    assert.equal(retry.redemption.id, reserved.redemption.id);
    const release = await inTransaction((session) => releaseCouponUsage(reserved.redemption._id, { session, reason: 'order_cancelled' }));
    assert.equal(release.changed, true);
    assert.equal((await inTransaction((session) => releaseCouponUsage(reserved.redemption._id, { session }))).changed, false);
    testCoupon = await Coupon.findById(testCoupon._id);
    assert.equal(testCoupon.reservedCount, 0);
  });
});
