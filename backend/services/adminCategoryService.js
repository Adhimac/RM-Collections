import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import { cleanupUnreferencedCloudinaryUrls } from './cloudinaryCleanupService.js';

const CATEGORY_FIELDS = new Set(['name', 'slug', 'description', 'image', 'status', 'displayOrder']);
const STRING_FIELDS = new Set(['name', 'slug', 'description', 'image', 'status']);

export class AdminCategoryError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AdminCategoryError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function assertBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AdminCategoryError('Request body must be an object.', 'INVALID_REQUEST');
  }
  const unknown = Object.keys(body).find((key) => !CATEGORY_FIELDS.has(key));
  if (unknown) {
    throw new AdminCategoryError(`Unsupported category field: ${unknown}.`, 'INVALID_REQUEST');
  }
  if (!Object.keys(body).length) {
    throw new AdminCategoryError('Request body must not be empty.', 'INVALID_REQUEST');
  }
  for (const [key, value] of Object.entries(body)) {
    if (STRING_FIELDS.has(key) && typeof value !== 'string') {
      throw new AdminCategoryError(`${key} must be a string.`, 'INVALID_CATEGORY_DATA');
    }
    if (key === 'displayOrder' && (!Number.isInteger(value) || value < 0)) {
      throw new AdminCategoryError(
        'displayOrder must be a non-negative integer.',
        'INVALID_CATEGORY_DATA'
      );
    }
  }
}

function validId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AdminCategoryError('Category ID is invalid.', 'INVALID_CATEGORY_ID');
  }
}

function serializeAdminCategory(category) {
  const record = category.toObject();
  const { _id, __v, ...fields } = record;
  return { id: _id.toString(), ...fields };
}

function parseListQuery(query) {
  const allowed = new Set(['page', 'limit', 'status', 'search']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) {
    throw new AdminCategoryError(`Unsupported query parameter: ${unknown}.`, 'INVALID_QUERY');
  }
  const parseInteger = (value, field, fallback, min, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      throw new AdminCategoryError(`${field} must be an integer.`, 'INVALID_QUERY');
    }
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < min || number > max) {
      throw new AdminCategoryError(`${field} must be between ${min} and ${max}.`, 'INVALID_QUERY');
    }
    return number;
  };
  const status = query.status ?? 'all';
  if (!['all', 'active', 'inactive'].includes(status)) {
    throw new AdminCategoryError('status must be all, active, or inactive.', 'INVALID_QUERY');
  }
  const search = query.search;
  if (
    search !== undefined &&
    (typeof search !== 'string' || !search.trim() || search.length > 100)
  ) {
    throw new AdminCategoryError(
      'search must contain between 1 and 100 characters.',
      'INVALID_QUERY'
    );
  }
  return {
    page: parseInteger(query.page, 'page', 1, 1, 1_000_000),
    limit: parseInteger(query.limit, 'limit', 50, 1, 100),
    status,
    search: search?.trim(),
  };
}

export async function createAdminCategory(body) {
  assertBody(body);
  const category = await Category.create(body);
  return serializeAdminCategory(category);
}

export async function listAdminCategories(query) {
  const options = parseListQuery(query);
  const filter = {};
  if (options.status !== 'all') filter.status = options.status;
  if (options.search)
    filter.name = { $regex: options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const skip = (options.page - 1) * options.limit;
  const [categories, total] = await Promise.all([
    Category.find(filter)
      .sort({ displayOrder: 1, name: 1, _id: 1 })
      .skip(skip)
      .limit(options.limit),
    Category.countDocuments(filter),
  ]);
  const totalPages = Math.ceil(total / options.limit);
  return {
    items: categories.map(serializeAdminCategory),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages,
      hasNextPage: options.page < totalPages,
      hasPreviousPage: options.page > 1 && total > 0,
    },
  };
}

export async function updateAdminCategory(id, body) {
  validId(id);
  assertBody(body);
  const category = await Category.findById(id);
  if (!category) throw new AdminCategoryError('Category was not found.', 'CATEGORY_NOT_FOUND', 404);
  const previousImageUrl = category.image;
  Object.assign(category, body);
  await category.save();
  if (previousImageUrl && previousImageUrl !== category.image) {
    await cleanupUnreferencedCloudinaryUrls([previousImageUrl]);
  }
  return serializeAdminCategory(category);
}

export async function deleteAdminCategory(id) {
  validId(id);
  const category = await Category.findById(id);
  if (!category) throw new AdminCategoryError('Category was not found.', 'CATEGORY_NOT_FOUND', 404);

  const [activeProducts, allProducts] = await Promise.all([
    Product.countDocuments({ category: category._id, status: 'active' }),
    Product.countDocuments({ category: category._id }),
  ]);
  if (activeProducts > 0) {
    throw new AdminCategoryError(
      'This category contains active products. Deactivate or reassign them before deleting it.',
      'CATEGORY_HAS_ACTIVE_PRODUCTS',
      409
    );
  }
  if (allProducts > 0) {
    throw new AdminCategoryError(
      'This category still has product records. Reassign or remove those records before deleting it.',
      'CATEGORY_IN_USE',
      409
    );
  }
  const imageUrl = category.image;
  await category.deleteOne();
  if (imageUrl) await cleanupUnreferencedCloudinaryUrls([imageUrl]);
  return serializeAdminCategory(category);
}

export async function setAdminCategoryStatus(id, status) {
  validId(id);
  if (!['active', 'inactive'].includes(status)) {
    throw new AdminCategoryError('status must be active or inactive.', 'INVALID_STATUS');
  }
  const category = await Category.findById(id);
  if (!category) throw new AdminCategoryError('Category was not found.', 'CATEGORY_NOT_FOUND', 404);
  category.status = status;
  await category.save();
  return serializeAdminCategory(category);
}
