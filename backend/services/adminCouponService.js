import mongoose from 'mongoose';
import Coupon from '../models/Coupon.js';
import CouponCustomerUsage from '../models/CouponCustomerUsage.js';
import Product from '../models/Product.js';

const FIELDS = new Set(['code', 'description', 'discountType', 'discountValue', 'applicableTo', 'applicableProducts', 'minimumOrderValue', 'maximumDiscountAmount', 'startAt', 'expiresAt', 'totalUsageLimit', 'perCustomerUsageLimit', 'isActive']);
export class AdminCouponError extends Error {
  constructor(message, code, statusCode = 400) { super(message); this.name = 'AdminCouponError'; this.code = code; this.statusCode = statusCode; }
}
function assertBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length)
    throw new AdminCouponError('Request body must be a non-empty object.', 'INVALID_REQUEST');
  const unknown = Object.keys(body).find((key) => !FIELDS.has(key));
  if (unknown) throw new AdminCouponError(`Unsupported coupon field: ${unknown}.`, 'INVALID_REQUEST');
  for (const field of ['code', 'description', 'discountType', 'applicableTo'])
    if (Object.hasOwn(body, field) && typeof body[field] !== 'string') throw new AdminCouponError(`${field} must be a string.`, 'INVALID_COUPON_DATA');
  if (Object.hasOwn(body, 'code') && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(body.code.trim()))
    throw new AdminCouponError('code must be 1 to 40 letters, digits, underscores, or hyphens.', 'INVALID_COUPON_DATA');
  if (Object.hasOwn(body, 'code')) body.code = body.code.trim().toUpperCase();
  if (Object.hasOwn(body, 'discountType') && !['percentage', 'fixed'].includes(body.discountType)) throw new AdminCouponError('discountType must be percentage or fixed.', 'INVALID_COUPON_DATA');
  if (Object.hasOwn(body, 'applicableTo') && !['entire_store', 'selected_products'].includes(body.applicableTo)) throw new AdminCouponError('applicableTo must be entire_store or selected_products.', 'INVALID_COUPON_DATA');
  for (const field of ['discountValue', 'minimumOrderValue', 'maximumDiscountAmount'])
    if (Object.hasOwn(body, field) && !(field === 'maximumDiscountAmount' && body[field] === null) && (typeof body[field] !== 'number' || !Number.isFinite(body[field]) || body[field] < 0 || Math.round(body[field] * 100) !== body[field] * 100)) throw new AdminCouponError(`${field} must be a non-negative INR number with at most two decimals.`, 'INVALID_COUPON_DATA');
  for (const field of ['totalUsageLimit', 'perCustomerUsageLimit'])
    if (Object.hasOwn(body, field) && body[field] !== null && (!Number.isSafeInteger(body[field]) || body[field] < 1)) throw new AdminCouponError(`${field} must be a positive integer or null.`, 'INVALID_COUPON_DATA');
  if (Object.hasOwn(body, 'isActive') && typeof body.isActive !== 'boolean') throw new AdminCouponError('isActive must be a boolean.', 'INVALID_COUPON_DATA');
  for (const field of ['startAt', 'expiresAt']) {
    if (!Object.hasOwn(body, field)) continue;
    if (typeof body[field] !== 'string' || !body[field].trim() || !Number.isFinite(Date.parse(body[field]))) throw new AdminCouponError(`${field} must be a valid date.`, 'INVALID_COUPON_DATA');
    body[field] = new Date(body[field]);
  }
  if (Object.hasOwn(body, 'applicableProducts')) {
    if (!Array.isArray(body.applicableProducts) || body.applicableProducts.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id))) throw new AdminCouponError('applicableProducts must contain valid product IDs.', 'INVALID_PRODUCT_ID');
    if (new Set(body.applicableProducts.map((id) => id.toLowerCase())).size !== body.applicableProducts.length) throw new AdminCouponError('applicableProducts must not contain duplicates.', 'INVALID_PRODUCT_ID');
  }
}
function idOrThrow(id) { if (!mongoose.isValidObjectId(id)) throw new AdminCouponError('Coupon ID is invalid.', 'INVALID_COUPON_ID'); }
function serialize(coupon) { const { _id, __v, ...fields } = coupon.toObject ? coupon.toObject() : coupon; return { id: String(_id), ...fields, applicableProducts: (fields.applicableProducts ?? []).map((item) => String(item?._id ?? item)) }; }
async function validateRelationships(data, current = {}, session) {
  const currentState = typeof current?.toObject === 'function' ? current.toObject() : current;
  const merged = { ...currentState, ...data };
  if (merged.discountType === 'percentage' && (merged.discountValue <= 0 || merged.discountValue > 100)) throw new AdminCouponError('Percentage discountValue must be greater than 0 and at most 100.', 'INVALID_COUPON_DATA');
  if (merged.discountType === 'fixed' && merged.maximumDiscountAmount != null) throw new AdminCouponError('maximumDiscountAmount is only supported for percentage coupons.', 'INVALID_COUPON_DATA');
  if (merged.startAt && merged.expiresAt && new Date(merged.expiresAt) <= new Date(merged.startAt)) throw new AdminCouponError('expiresAt must be later than startAt.', 'INVALID_COUPON_DATA');
  if (merged.applicableTo === 'selected_products' && !(merged.applicableProducts?.length)) throw new AdminCouponError('Selected-product coupons require at least one product.', 'INVALID_COUPON_DATA');
  if (merged.applicableTo === 'entire_store' && merged.applicableProducts?.length) throw new AdminCouponError('Whole-store coupons cannot specify products.', 'INVALID_COUPON_DATA');
  if (merged.applicableProducts?.length) {
    let query = Product.countDocuments({ _id: { $in: merged.applicableProducts } });
    if (session) query = query.session(session);
    const found = await query;
    if (found !== merged.applicableProducts.length) throw new AdminCouponError('One or more products do not exist.', 'INVALID_PRODUCT_ID', 404);
  }
}
function parseQuery(query) {
  const allowed = new Set(['page', 'limit', 'status', 'search']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) throw new AdminCouponError(`Unsupported query parameter: ${unknown}.`, 'INVALID_QUERY');
  const integer = (value, name, fallback, min, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) throw new AdminCouponError(`${name} must be between ${min} and ${max}.`, 'INVALID_QUERY');
    return Number(value);
  };
  const status = query.status ?? 'all';
  if (!['all', 'active', 'inactive'].includes(status)) throw new AdminCouponError('status must be all, active, or inactive.', 'INVALID_QUERY');
  if (query.search !== undefined && (typeof query.search !== 'string' || !query.search.trim() || query.search.length > 100)) throw new AdminCouponError('search must contain between 1 and 100 characters.', 'INVALID_QUERY');
  return { page: integer(query.page, 'page', 1, 1, 1000000), limit: integer(query.limit, 'limit', 50, 1, 100), status, search: query.search?.trim() };
}
export async function listAdminCoupons(query) {
  const options = parseQuery(query); const filter = {};
  if (options.status !== 'all') filter.isActive = options.status === 'active';
  if (options.search) filter.$or = ['code', 'description'].map((field) => ({ [field]: { $regex: options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }));
  const skip = (options.page - 1) * options.limit;
  const [items, total] = await Promise.all([Coupon.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(options.limit), Coupon.countDocuments(filter)]);
  const totalPages = Math.ceil(total / options.limit);
  return { items: items.map(serialize), pagination: { page: options.page, limit: options.limit, total, totalPages, hasNextPage: options.page < totalPages, hasPreviousPage: options.page > 1 && total > 0 } };
}
export async function getAdminCoupon(id) { idOrThrow(id); const coupon = await Coupon.findById(id); if (!coupon) throw new AdminCouponError('Coupon was not found.', 'COUPON_NOT_FOUND', 404); return serialize(coupon); }
export async function createAdminCoupon(body) { assertBody(body); await validateRelationships(body); const coupon = await Coupon.create(body); return serialize(coupon); }
export async function updateAdminCoupon(id, body) {
  idOrThrow(id); assertBody(body);
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const coupon = await Coupon.findById(id).session(session);
      if (!coupon) throw new AdminCouponError('Coupon was not found.', 'COUPON_NOT_FOUND', 404);

      const previousRevision = coupon.revision;
      const changes = { ...body };
      for (const field of ['maximumDiscountAmount', 'totalUsageLimit', 'perCustomerUsageLimit']) {
        if (changes[field] === null) changes[field] = undefined;
      }
      await validateRelationships(changes, coupon, session);
      if (Object.hasOwn(changes, 'totalUsageLimit') && changes.totalUsageLimit != null &&
          changes.totalUsageLimit < (coupon.reservedCount ?? 0) + (coupon.redeemedCount ?? 0))
        throw new AdminCouponError('totalUsageLimit cannot be lower than currently reserved and redeemed capacity.', 'USAGE_LIMIT_BELOW_USAGE', 409);
      if (Object.hasOwn(changes, 'perCustomerUsageLimit') && changes.perCustomerUsageLimit != null) {
        const overLimit = await CouponCustomerUsage.aggregate([
          { $match: { coupon: coupon._id } },
          { $project: { count: { $add: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$redeemedCount', 0] }] } } },
          { $match: { count: { $gt: changes.perCustomerUsageLimit } } },
          { $limit: 1 },
        ]).session(session);
        if (overLimit.length) throw new AdminCouponError('perCustomerUsageLimit cannot be lower than a customer usage count.', 'CUSTOMER_USAGE_LIMIT_BELOW_USAGE', 409);
      }

      coupon.set(changes);
      // Validate the merged document so cross-field validators see unchanged siblings.
      await coupon.validate();

      const saveConditions = { revision: previousRevision };
      if (Object.hasOwn(changes, 'totalUsageLimit') && changes.totalUsageLimit != null) {
        saveConditions.$expr = {
          $lte: [
            { $add: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$redeemedCount', 0] }] },
            changes.totalUsageLimit,
          ],
        };
      }
      coupon.revision = previousRevision + 1;
      coupon.$where = saveConditions;
      try {
        await coupon.save({ session });
      } catch (error) {
        if (error instanceof mongoose.Error.DocumentNotFoundError) {
          const code = Object.hasOwn(changes, 'totalUsageLimit') && changes.totalUsageLimit != null
            ? 'USAGE_LIMIT_BELOW_USAGE'
            : 'COUPON_UPDATE_CONFLICT';
          throw new AdminCouponError('Coupon changed concurrently; reload and retry the edit.', code, 409);
        }
        throw error;
      }
      result = serialize(coupon);
    });
  } finally { await session.endSession(); }
  return result;
}
export async function setAdminCouponStatus(id, isActive) { idOrThrow(id); if (typeof isActive !== 'boolean') throw new AdminCouponError('isActive must be a boolean.', 'INVALID_STATUS'); const coupon = await Coupon.findById(id); if (!coupon) throw new AdminCouponError('Coupon was not found.', 'COUPON_NOT_FOUND', 404); coupon.isActive = isActive; await coupon.save(); return serialize(coupon); }
