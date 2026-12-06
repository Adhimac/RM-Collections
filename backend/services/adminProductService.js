import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import { cleanupUnreferencedCloudinaryUrls } from './cloudinaryCleanupService.js';

const PRODUCT_FIELDS = new Set([
  'sku',
  'slug',
  'name',
  'description',
  'price',
  'oldPrice',
  'images',
  'category',
  'subcategory',
  'sizes',
  'colours',
  'variants',
  'stock',
  'specifications',
  'badge',
  'status',
  'isFeatured',
  'isBestseller',
]);
const STRING_FIELDS = new Set([
  'sku',
  'slug',
  'name',
  'description',
  'category',
  'subcategory',
  'badge',
  'status',
]);
const NUMBER_FIELDS = new Set(['price', 'oldPrice', 'stock']);
const BOOLEAN_FIELDS = new Set(['isFeatured', 'isBestseller']);
const ARRAY_FIELDS = new Set(['images', 'sizes', 'colours', 'variants', 'specifications']);
const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: -1 },
  'name-asc': { name: 1, _id: 1 },
  'name-desc': { name: -1, _id: -1 },
};

export class AdminCatalogError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AdminCatalogError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function assertBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AdminCatalogError('Request body must be an object.', 'INVALID_REQUEST');
  }
  const unknown = Object.keys(body).find((key) => !PRODUCT_FIELDS.has(key));
  if (unknown)
    throw new AdminCatalogError(`Unsupported product field: ${unknown}.`, 'INVALID_REQUEST');
  if (!Object.keys(body).length)
    throw new AdminCatalogError('Request body must not be empty.', 'INVALID_REQUEST');

  for (const [key, value] of Object.entries(body)) {
    if (STRING_FIELDS.has(key) && typeof value !== 'string') {
      throw new AdminCatalogError(`${key} must be a string.`, 'INVALID_PRODUCT_DATA');
    }
    if (NUMBER_FIELDS.has(key) && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new AdminCatalogError(`${key} must be a finite number.`, 'INVALID_PRODUCT_DATA');
    }
    if (BOOLEAN_FIELDS.has(key) && typeof value !== 'boolean') {
      throw new AdminCatalogError(`${key} must be a boolean.`, 'INVALID_PRODUCT_DATA');
    }
    if (ARRAY_FIELDS.has(key) && !Array.isArray(value)) {
      throw new AdminCatalogError(`${key} must be an array.`, 'INVALID_PRODUCT_DATA');
    }
    if (key === 'variants') {
      const allowedVariantFields = new Set(['sku', 'size', 'colour', 'stock']);
      for (const variant of value) {
        if (
          !variant ||
          typeof variant !== 'object' ||
          Array.isArray(variant) ||
          Object.keys(variant).some((field) => !allowedVariantFields.has(field))
        ) {
          throw new AdminCatalogError(
            'Variant data contains an unsupported field.',
            'INVALID_PRODUCT_DATA'
          );
        }
      }
    }
  }
  if (Object.hasOwn(body, 'category') && !mongoose.isValidObjectId(body.category)) {
    throw new AdminCatalogError('category must be a valid category ID.', 'INVALID_CATEGORY_ID');
  }
}

async function assertCategoryExists(categoryId) {
  if (categoryId && !(await Category.exists({ _id: categoryId }))) {
    throw new AdminCatalogError('The selected category does not exist.', 'CATEGORY_NOT_FOUND', 404);
  }
}

function serializeAdminProduct(product) {
  const record = product.toObject({ flattenMaps: true });
  const category = record.category && typeof record.category === 'object' ? record.category : null;
  const { _id, __v, category: _category, reservedStock: _reservedStock, ...fields } = record;
  if (Array.isArray(fields.variants)) {
    fields.variants = fields.variants.map(
      ({ reservedStock: _variantReserved, ...variant }) => variant
    );
  }
  return {
    id: _id.toString(),
    ...fields,
    categoryId: category?._id?.toString() ?? record.category?.toString(),
    category: category
      ? {
          id: category._id.toString(),
          name: category.name,
          slug: category.slug,
          status: category.status,
        }
      : null,
  };
}

function parseListQuery(query) {
  const allowed = new Set(['page', 'limit', 'status', 'search', 'sort']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown)
    throw new AdminCatalogError(`Unsupported query parameter: ${unknown}.`, 'INVALID_QUERY');

  const parseIntValue = (value, field, fallback, min, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      throw new AdminCatalogError(`${field} must be an integer.`, 'INVALID_QUERY');
    }
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < min || number > max) {
      throw new AdminCatalogError(`${field} must be between ${min} and ${max}.`, 'INVALID_QUERY');
    }
    return number;
  };
  const status = query.status ?? 'all';
  if (!['all', 'active', 'inactive'].includes(status)) {
    throw new AdminCatalogError('status must be all, active, or inactive.', 'INVALID_QUERY');
  }
  const search = query.search;
  if (
    search !== undefined &&
    (typeof search !== 'string' || !search.trim() || search.length > 100)
  ) {
    throw new AdminCatalogError(
      'search must contain between 1 and 100 characters.',
      'INVALID_QUERY'
    );
  }
  const sort = query.sort ?? 'newest';
  if (typeof sort !== 'string' || !Object.hasOwn(SORTS, sort)) {
    throw new AdminCatalogError(
      `sort must be one of: ${Object.keys(SORTS).join(', ')}.`,
      'INVALID_QUERY'
    );
  }
  return {
    page: parseIntValue(query.page, 'page', 1, 1, 1_000_000),
    limit: parseIntValue(query.limit, 'limit', 20, 1, 100),
    status,
    search: search?.trim(),
    sort,
  };
}

function validId(id, entity) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AdminCatalogError(`${entity} ID is invalid.`, `INVALID_${entity.toUpperCase()}_ID`);
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createAdminProduct(body) {
  assertBody(body);
  await assertCategoryExists(body.category);
  const product = new Product(body);
  await product.save();
  await product.populate({ path: 'category', select: 'name slug status' });
  return serializeAdminProduct(product);
}

export async function listAdminProducts(query) {
  const options = parseListQuery(query);
  const filter = {};
  if (options.status !== 'all') filter.status = options.status;
  if (options.search) {
    const pattern = new RegExp(escapeRegex(options.search), 'i');
    filter.$or = [{ name: pattern }, { sku: pattern }, { slug: pattern }];
  }
  const skip = (options.page - 1) * options.limit;
  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate({ path: 'category', select: 'name slug status' })
      .sort(SORTS[options.sort])
      .skip(skip)
      .limit(options.limit),
    Product.countDocuments(filter),
  ]);
  const totalPages = Math.ceil(total / options.limit);
  return {
    items: products.map(serializeAdminProduct),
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

export async function getAdminProduct(id) {
  validId(id, 'product');
  const product = await Product.findById(id).populate({
    path: 'category',
    select: 'name slug status',
  });
  if (!product) throw new AdminCatalogError('Product was not found.', 'PRODUCT_NOT_FOUND', 404);
  return serializeAdminProduct(product);
}

export async function updateAdminProduct(id, body) {
  validId(id, 'product');
  assertBody(body);
  const product = await Product.findById(id);
  if (!product) throw new AdminCatalogError('Product was not found.', 'PRODUCT_NOT_FOUND', 404);
  const previousImageUrls = product.images.map((image) => image.url);
  await assertCategoryExists(body.category);
  if (Array.isArray(body.variants)) {
    const currentVariants = product.variants ?? [];
    const hasVariantReservations = currentVariants.some((variant) => variant.reservedStock > 0);
    if (body.variants.length === 0 && hasVariantReservations) {
      throw new AdminCatalogError(
        'Variants with stock reserved by pending orders cannot be removed or converted yet.',
        'VARIANT_STOCK_RESERVED',
        409
      );
    }
    if (body.variants.length > 0 && product.reservedStock > 0) {
      throw new AdminCatalogError(
        'Product-level stock reserved by pending orders cannot be converted to variants yet.',
        'PRODUCT_STOCK_RESERVED',
        409
      );
    }
    const existingBySku = new Map(
      currentVariants.map((variant) => [variant.sku.toUpperCase(), variant])
    );
    for (const current of currentVariants.filter((variant) => variant.reservedStock > 0)) {
      const replacement = body.variants.find(
        (variant) =>
          typeof variant?.sku === 'string' &&
          variant.sku.toUpperCase() === current.sku.toUpperCase()
      );
      if (
        !replacement ||
        replacement.size !== current.size ||
        replacement.colour !== current.colour
      ) {
        throw new AdminCatalogError(
          'A variant with reserved stock cannot be removed, renamed, or have its options changed until pending orders finish.',
          'VARIANT_STOCK_RESERVED',
          409
        );
      }
    }
    body.variants = body.variants.map((variant) => {
      if (!variant || typeof variant !== 'object' || typeof variant.sku !== 'string')
        return variant;
      return {
        ...variant,
        reservedStock: existingBySku.get(variant.sku.toUpperCase())?.reservedStock ?? 0,
      };
    });
  }
  Object.assign(product, body);
  if (Array.isArray(body.variants) && body.variants.length > 0 && !Object.hasOwn(body, 'stock')) {
    product.stock = undefined;
  }
  await product.save();
  const retainedImageUrls = new Set(product.images.map((image) => image.url));
  await cleanupUnreferencedCloudinaryUrls(previousImageUrls.filter((url) => !retainedImageUrls.has(url)));
  await product.populate({ path: 'category', select: 'name slug status' });
  return serializeAdminProduct(product);
}

export async function deactivateAdminProduct(id) {
  validId(id, 'product');
  const product = await Product.findById(id);
  if (!product) throw new AdminCatalogError('Product was not found.', 'PRODUCT_NOT_FOUND', 404);
  product.status = 'inactive';
  await product.save();
  await product.populate({ path: 'category', select: 'name slug status' });
  return serializeAdminProduct(product);
}

export async function setAdminProductStatus(id, status) {
  validId(id, 'product');
  if (!['active', 'inactive'].includes(status)) {
    throw new AdminCatalogError('status must be active or inactive.', 'INVALID_STATUS');
  }
  const product = await Product.findById(id);
  if (!product) throw new AdminCatalogError('Product was not found.', 'PRODUCT_NOT_FOUND', 404);
  product.status = status;
  await product.save();
  await product.populate({ path: 'category', select: 'name slug status' });
  return serializeAdminProduct(product);
}
