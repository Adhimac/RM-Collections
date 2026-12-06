import mongoose from 'mongoose';
import Coupon from '../models/Coupon.js';
import CouponRedemption from '../models/CouponRedemption.js';
import CouponCustomerUsage from '../models/CouponCustomerUsage.js';

export class CouponError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'CouponError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const toPaise = (amount, field) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || Math.round(amount * 100) !== amount * 100)
    throw new CouponError(`${field} must be a non-negative INR amount with at most two decimals.`, 'INVALID_COUPON_DATA');
  return Math.round(amount * 100);
};

export function calculateCouponDiscount(coupon, lines, { now = new Date(), verifiedCustomerId = null } = {}) {
  if (!coupon || !Array.isArray(lines) || !lines.length)
    throw new CouponError('Coupon and order lines are required.', 'INVALID_COUPON_CALCULATION');
  if (!coupon.isActive) throw new CouponError('Coupon is inactive.', 'COUPON_INACTIVE', 409);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new CouponError('Current date is invalid.', 'INVALID_DATE');
  if (now < new Date(coupon.startAt)) throw new CouponError('Coupon is not active yet.', 'COUPON_NOT_STARTED', 409);
  if (now >= new Date(coupon.expiresAt)) throw new CouponError('Coupon has expired.', 'COUPON_EXPIRED', 409);
  if (coupon.totalUsageLimit != null && (coupon.reservedCount ?? 0) + (coupon.redeemedCount ?? 0) >= coupon.totalUsageLimit)
    throw new CouponError('Coupon usage limit has been reached.', 'COUPON_USAGE_LIMIT_REACHED', 409);
  // Guest names, phones, and emails are deliberately not accepted as identity inputs.
  if (coupon.perCustomerUsageLimit != null && !verifiedCustomerId)
    throw new CouponError('This coupon requires a verified customer identity.', 'VERIFIED_CUSTOMER_REQUIRED', 409);

  const eligibleIds = new Set((coupon.applicableProducts ?? []).map((id) => String(id?._id ?? id)));
  let eligibleSubtotalPaise = 0;
  for (const line of lines) {
    const productId = String(line.productId?._id ?? line.productId ?? '');
    if (!mongoose.isValidObjectId(productId) || !Number.isSafeInteger(line.quantity) || line.quantity < 1)
      throw new CouponError('Order line contains an invalid product or quantity.', 'INVALID_ORDER_LINES');
    if (typeof line.unitPrice !== 'number') throw new CouponError('Authoritative unit prices are required.', 'INVALID_ORDER_LINES');
    const unitPricePaise = toPaise(line.unitPrice, 'unitPrice');
    if (coupon.applicableTo === 'entire_store' || eligibleIds.has(productId)) {
      eligibleSubtotalPaise += unitPricePaise * line.quantity;
      if (!Number.isSafeInteger(eligibleSubtotalPaise)) throw new CouponError('Eligible subtotal is too large.', 'INVALID_ORDER_LINES');
    }
  }
  if (eligibleSubtotalPaise < toPaise(coupon.minimumOrderValue ?? 0, 'minimumOrderValue'))
    throw new CouponError('Order does not meet the coupon minimum.', 'COUPON_MINIMUM_NOT_MET', 409);

  let discountPaise;
  if (coupon.discountType === 'percentage') {
    const percentageHundredths = Math.round(coupon.discountValue * 100);
    discountPaise = Math.round((eligibleSubtotalPaise * percentageHundredths) / 10000);
    if (coupon.maximumDiscountAmount != null)
      discountPaise = Math.min(discountPaise, toPaise(coupon.maximumDiscountAmount, 'maximumDiscountAmount'));
  } else if (coupon.discountType === 'fixed') {
    discountPaise = toPaise(coupon.discountValue, 'discountValue');
  } else throw new CouponError('Coupon discount type is invalid.', 'INVALID_COUPON_DATA');
  discountPaise = Math.min(discountPaise, eligibleSubtotalPaise);
  return { eligibleSubtotal: eligibleSubtotalPaise / 100, discountAmount: discountPaise / 100, currency: 'INR' };
}

function requireSession(session) {
  if (!session) throw new CouponError('A MongoDB transaction session is required.', 'TRANSACTION_REQUIRED');
}

function serializeTerms(coupon) {
  return {
    code: coupon.code,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    applicableTo: coupon.applicableTo,
    applicableProducts: coupon.applicableProducts ?? [],
    minimumOrderValue: coupon.minimumOrderValue,
    ...(coupon.maximumDiscountAmount == null ? {} : { maximumDiscountAmount: coupon.maximumDiscountAmount }),
  };
}

function sameObjectId(left, right) {
  return left == null ? right == null : right != null && String(left) === String(right);
}

function hasCapacityExpression(limitField) {
  return { $or: [
    { $eq: [{ $ifNull: [limitField, null] }, null] },
    { $lt: [
      { $add: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$redeemedCount', 0] }] },
      limitField,
    ] },
  ] };
}

async function reserveCustomerCapacity(coupon, customerId, session) {
  if (!customerId) {
    if (coupon.perCustomerUsageLimit != null)
      throw new CouponError('A verified customer identity is required for this coupon.', 'VERIFIED_CUSTOMER_REQUIRED', 409);
    return;
  }
  if (!mongoose.isValidObjectId(customerId))
    throw new CouponError('A verified customer identity is required for this coupon.', 'VERIFIED_CUSTOMER_REQUIRED', 409);
  // Create the zeroed bucket separately. Concurrent first inserts can race on the
  // unique key; label that duplicate as transient so the caller-owned transaction
  // retries the whole reservation callback and observes the winning document.
  try {
    await CouponCustomerUsage.updateOne(
      { coupon: coupon._id, customer: customerId },
      { $setOnInsert: { coupon: coupon._id, customer: customerId, reservedCount: 0, redeemedCount: 0 } },
      { upsert: true, setDefaultsOnInsert: false, session }
    );
  } catch (error) {
    if (error?.code === 11000 && typeof error.addErrorLabel === 'function')
      error.addErrorLabel('TransientTransactionError');
    throw error;
  }

  const filter = { coupon: coupon._id, customer: customerId };
  if (coupon.perCustomerUsageLimit != null) {
    filter.$expr = { $lt: [
      { $add: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$redeemedCount', 0] }] },
      coupon.perCustomerUsageLimit,
    ] };
  }
  const usage = await CouponCustomerUsage.findOneAndUpdate(
    filter,
    { $inc: { reservedCount: 1 } },
    { returnDocument: 'after', runValidators: true, session }
  );
  if (!usage) throw new CouponError('Customer coupon usage limit has been reached.', 'CUSTOMER_COUPON_LIMIT_REACHED', 409);
}

// Caller owns the transaction and must include order/stock/session writes in it.
export async function reserveCouponUsage(couponId, {
  session, checkoutSessionId, checkoutKey, orderId, reservationExpiresAt,
  discountAmount, verifiedCustomerId, now = new Date(),
} = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(couponId) || !mongoose.isValidObjectId(checkoutSessionId))
    throw new CouponError('Coupon and checkout session IDs are required.', 'INVALID_RESERVATION');
  if (orderId != null && !mongoose.isValidObjectId(orderId))
    throw new CouponError('Order ID is invalid.', 'INVALID_ORDER_ID');
  const stableKey = typeof checkoutKey === 'string' && checkoutKey.trim()
    ? checkoutKey.trim()
    : String(checkoutSessionId);
  if (stableKey.length > 160) throw new CouponError('checkoutKey is too long.', 'INVALID_RESERVATION');
  const discountPaise = toPaise(discountAmount, 'discountAmount');
  const expiry = new Date(reservationExpiresAt);
  if (!Number.isFinite(expiry.getTime()) || expiry <= now)
    throw new CouponError('Reservation expiry must be in the future.', 'INVALID_RESERVATION');

  const prior = await CouponRedemption.findOne({ coupon: couponId, checkoutSession: checkoutSessionId }).session(session);
  if (prior) {
    if (prior.checkoutKey !== stableKey || toPaise(prior.appliedDiscountAmount, 'appliedDiscountAmount') !== discountPaise || !sameObjectId(prior.verifiedCustomer, verifiedCustomerId))
      throw new CouponError('This checkout session already has a different coupon reservation.', 'COUPON_RESERVATION_CONFLICT', 409);
    if (['released', 'expired', 'refunded'].includes(prior.state))
      throw new CouponError('This coupon reservation is terminal and cannot be reused.', 'COUPON_RESERVATION_TERMINAL', 409);
    if (prior.state === 'reserved' && prior.reservationExpiresAt <= now)
      throw new CouponError('This coupon reservation has expired and must be reconciled.', 'COUPON_RESERVATION_EXPIRED', 409);
    return { coupon: await Coupon.findById(couponId).session(session), redemption: prior, replayed: true };
  }

  const initialCoupon = await Coupon.findById(couponId).session(session);
  if (!initialCoupon) throw new CouponError('Coupon was not found.', 'COUPON_UNAVAILABLE', 404);
  if (initialCoupon.perCustomerUsageLimit != null && (!verifiedCustomerId || !mongoose.isValidObjectId(verifiedCustomerId)))
    throw new CouponError('A verified customer identity is required for this coupon.', 'VERIFIED_CUSTOMER_REQUIRED', 409);

  const coupon = await Coupon.findOneAndUpdate(
    {
      _id: couponId,
      isActive: true,
      startAt: { $lte: now },
      expiresAt: { $gt: now },
      $expr: hasCapacityExpression('$totalUsageLimit'),
    },
    { $inc: { reservedCount: 1 } },
    { returnDocument: 'after', runValidators: true, session }
  );
  if (!coupon) throw new CouponError('Coupon is inactive, outside its valid dates, missing, or at its global usage limit.', 'COUPON_UNAVAILABLE', 409);
  await reserveCustomerCapacity(coupon, verifiedCustomerId, session);
  const [redemption] = await CouponRedemption.create([{
    coupon: coupon._id,
    ...(orderId ? { order: orderId } : {}),
    checkoutSession: checkoutSessionId,
    checkoutKey: stableKey,
    ...(verifiedCustomerId ? { verifiedCustomer: verifiedCustomerId } : {}),
    reservationExpiresAt: expiry,
    appliedDiscountAmount: discountPaise / 100,
    couponRevision: coupon.revision,
    couponTerms: serializeTerms(coupon),
    state: 'reserved',
    reservedAt: now,
  }], { session });
  return { coupon, redemption, replayed: false };
}

export async function attachCouponReservationToOrder(redemptionId, orderId, { session } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(redemptionId) || !mongoose.isValidObjectId(orderId))
    throw new CouponError('Reservation and order IDs are invalid.', 'INVALID_RESERVATION');
  const result = await CouponRedemption.findOneAndUpdate(
    { _id: redemptionId, state: 'reserved', $or: [{ order: { $exists: false } }, { order: orderId }] },
    { $set: { order: orderId } }, { returnDocument: 'after', session }
  );
  if (result) return result;
  throw new CouponError('Reservation is missing, terminal, or attached to another order.', 'COUPON_RESERVATION_CONFLICT', 409);
}

async function changeCounter(reservation, from, to, session) {
  const couponDelta = {};
  if (from === 'reserved') couponDelta.reservedCount = -1;
  if (to === 'reserved') couponDelta.reservedCount = 1;
  if (from === 'redeemed') couponDelta.redeemedCount = -1;
  if (to === 'redeemed') couponDelta.redeemedCount = 1;
  if (Object.keys(couponDelta).length) {
    const filter = { _id: reservation.coupon };
    if (couponDelta.reservedCount === -1) filter.reservedCount = { $gte: 1 };
    if (couponDelta.redeemedCount === -1) filter.redeemedCount = { $gte: 1 };
    const result = await Coupon.updateOne(filter, { $inc: couponDelta }, { session });
    if (result.modifiedCount !== 1) throw new CouponError('Coupon counters are inconsistent with the reservation.', 'COUPON_COUNTER_INCONSISTENT', 500);
  }
  if (reservation.verifiedCustomer) {
    const customerDelta = {};
    if (from === 'reserved') customerDelta.reservedCount = -1;
    if (to === 'reserved') customerDelta.reservedCount = 1;
    if (from === 'redeemed') customerDelta.redeemedCount = -1;
    if (to === 'redeemed') customerDelta.redeemedCount = 1;
    if (Object.keys(customerDelta).length) {
      const filter = { coupon: reservation.coupon, customer: reservation.verifiedCustomer };
      if (customerDelta.reservedCount === -1) filter.reservedCount = { $gte: 1 };
      if (customerDelta.redeemedCount === -1) filter.redeemedCount = { $gte: 1 };
      const result = await CouponCustomerUsage.updateOne(filter, { $inc: customerDelta }, { session });
      if (result.modifiedCount !== 1) throw new CouponError('Customer coupon counters are inconsistent with the reservation.', 'CUSTOMER_COUPON_COUNTER_INCONSISTENT', 500);
    }
  }
}

async function transitionReservation(id, { session, from = 'reserved', to, now = new Date(), reason = '' } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(id)) throw new CouponError('Reservation ID is invalid.', 'INVALID_RESERVATION');
  const prior = await CouponRedemption.findById(id).session(session);
  if (!prior) throw new CouponError('Coupon reservation was not found.', 'COUPON_RESERVATION_NOT_FOUND', 404);
  if (prior.state === to) return { redemption: prior, changed: false };
  if (prior.state !== from) throw new CouponError(`Cannot transition coupon reservation from ${prior.state} to ${to}.`, 'COUPON_RESERVATION_CONFLICT', 409);
  if (to === 'redeemed' && prior.reservationExpiresAt <= now)
    throw new CouponError('Expired coupon reservation cannot be redeemed.', 'COUPON_RESERVATION_EXPIRED', 409);
  if (to === 'expired' && prior.reservationExpiresAt > now)
    throw new CouponError('Coupon reservation is not due to expire.', 'COUPON_RESERVATION_NOT_DUE', 409);
  const stamps = { redeemed: 'redeemedAt', released: 'releasedAt', expired: 'expiredAt', refunded: 'refundedAt' };
  const update = { $set: { state: to, [stamps[to]]: now } };
  if (to === 'released') update.$set.releaseReason = String(reason || 'unspecified').slice(0, 120);
  const transitionFilter = { _id: id, state: from };
  if (to === 'expired') transitionFilter.reservationExpiresAt = { $lte: now };
  if (to === 'redeemed') transitionFilter.reservationExpiresAt = { $gt: now };
  const changed = await CouponRedemption.findOneAndUpdate(transitionFilter, update, { returnDocument: 'after', session });
  if (!changed) {
    const current = await CouponRedemption.findById(id).session(session);
    if (current?.state === to) return { redemption: current, changed: false };
    throw new CouponError('Coupon reservation changed concurrently.', 'COUPON_RESERVATION_CONFLICT', 409);
  }
  await changeCounter(changed, from, to, session);
  return { redemption: changed, changed: true };
}

export async function redeemCouponUsage(id, options = {}) {
  return transitionReservation(id, { ...options, from: 'reserved', to: 'redeemed' });
}
export async function releaseCouponUsage(id, options = {}) {
  return transitionReservation(id, { ...options, from: 'reserved', to: 'released' });
}
export async function expireCouponReservation(id, options = {}) {
  return transitionReservation(id, { ...options, from: 'reserved', to: 'expired' });
}
export async function reverseCouponUsage(id, options = {}) {
  return transitionReservation(id, { ...options, from: 'redeemed', to: 'refunded' });
}

// Rebuild aggregate counters from reservation states inside the caller's transaction.
// The Coupon write serializes this repair with concurrent reservation transitions.
export async function reconcileCouponUsageCounters(couponId, { session } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(couponId)) throw new CouponError('Coupon ID is invalid.', 'INVALID_COUPON_ID');
  const coupon = await Coupon.findById(couponId).session(session);
  if (!coupon) throw new CouponError('Coupon was not found.', 'COUPON_UNAVAILABLE', 404);
  const totals = await CouponRedemption.aggregate([
    { $match: { coupon: new mongoose.Types.ObjectId(couponId) } },
    { $group: { _id: '$state', count: { $sum: 1 } } },
  ]).session(session);
  const expected = Object.fromEntries(totals.map(({ _id, count }) => [_id, count]));
  const reservedCount = expected.reserved ?? 0;
  const redeemedCount = expected.redeemed ?? 0;
  // Always write a serialization marker, even when global totals match. This
  // makes customer-bucket repairs conflict with concurrent reservations too.
  const result = await Coupon.updateOne(
    { _id: coupon._id },
    { $set: { reservedCount, redeemedCount }, $inc: { counterReconciliationVersion: 1 } },
    { session }
  );
  if (result.modifiedCount !== 1) throw new CouponError('Coupon counters could not be reconciled.', 'COUPON_COUNTER_INCONSISTENT', 500);

  const customerTotals = await CouponRedemption.aggregate([
    { $match: { coupon: new mongoose.Types.ObjectId(couponId), verifiedCustomer: { $exists: true } } },
    { $match: { state: { $in: ['reserved', 'redeemed'] } } },
    { $group: {
      _id: { customer: '$verifiedCustomer', state: '$state' },
      count: { $sum: 1 },
    } },
  ]).session(session);
  const expectedByCustomer = new Map();
  for (const row of customerTotals) {
    const customerId = String(row._id.customer);
    const usage = expectedByCustomer.get(customerId) ?? { reservedCount: 0, redeemedCount: 0 };
    usage[row._id.state === 'reserved' ? 'reservedCount' : 'redeemedCount'] = row.count;
    expectedByCustomer.set(customerId, usage);
  }
  const existingUsage = await CouponCustomerUsage.find({ coupon: coupon._id }).session(session);
  const customerIds = new Set([...existingUsage.map((usage) => String(usage.customer)), ...expectedByCustomer.keys()]);
  for (const customerId of customerIds) {
    const expectedUsage = expectedByCustomer.get(customerId) ?? { reservedCount: 0, redeemedCount: 0 };
    const current = existingUsage.find((usage) => String(usage.customer) === customerId);
    if (current && current.reservedCount === expectedUsage.reservedCount && current.redeemedCount === expectedUsage.redeemedCount) continue;
    await CouponCustomerUsage.updateOne(
      { coupon: coupon._id, customer: new mongoose.Types.ObjectId(customerId) },
      {
        $set: expectedUsage,
        $setOnInsert: { coupon: coupon._id, customer: new mongoose.Types.ObjectId(customerId) },
      },
      { upsert: true, session }
    );
  }
  return { couponId: coupon._id, reservedCount, redeemedCount, customersReconciled: customerIds.size };
}

export async function reconcileCouponUsageCountersForOrder(orderId, { session } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(orderId)) throw new CouponError('Order ID is invalid.', 'INVALID_ORDER_ID');
  const couponIds = await CouponRedemption.distinct('coupon', { order: orderId }).session(session);
  const results = [];
  for (const couponId of couponIds) results.push(await reconcileCouponUsageCounters(couponId, { session }));
  return results;
}

export async function releaseCouponReservationsForOrder(orderId, { session, now = new Date(), reason = 'order_unpayable' } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(orderId)) throw new CouponError('Order ID is invalid.', 'INVALID_ORDER_ID');
  const reservations = await CouponRedemption.find({ order: orderId, state: 'reserved' }).session(session);
  const results = [];
  for (const reservation of reservations) {
    results.push(reservation.reservationExpiresAt <= now
      ? await expireCouponReservation(reservation._id, { session, now })
      : await releaseCouponUsage(reservation._id, { session, now, reason }));
  }
  return results;
}

// Call from the existing order expiry/cancellation transaction, alongside stock release.
export async function expireCouponReservationsForOrder(orderId, { session, now = new Date() } = {}) {
  requireSession(session);
  if (!mongoose.isValidObjectId(orderId)) throw new CouponError('Order ID is invalid.', 'INVALID_ORDER_ID');
  const reservations = await CouponRedemption.find({ order: orderId, state: 'reserved', reservationExpiresAt: { $lte: now } }).session(session);
  const results = [];
  for (const reservation of reservations) results.push(await expireCouponReservation(reservation._id, { session, now }));
  return results;
}
