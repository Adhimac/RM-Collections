import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Product from '../models/Product.js';

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: -1 },
  'name-asc': { name: 1, _id: 1 },
  'name-desc': { name: -1, _id: -1 },
  featured: { isFeatured: -1, createdAt: -1, _id: -1 },
};
const ALLOWED_QUERY_FIELDS = new Set([
  'category',
  'search',
  'minPrice',
  'maxPrice',
  'sort',
  'page',
  'limit',
]);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class ProductQueryError extends Error {
  constructor(message, code = 'INVALID_QUERY') {
    super(message);
    this.name = 'ProductQueryError';
    this.code = code;
    this.statusCode = 400;
  }
}

export class ProductNotFoundError extends Error {
  constructor() {
    super('Product was not found.');
    this.name = 'ProductNotFoundError';
    this.code = 'PRODUCT_NOT_FOUND';
    this.statusCode = 404;
  }
}

function parseSingleString(value, name) {
  if (typeof value !== 'string')
    throw new ProductQueryError(`${name} must be provided once as a string.`);
  return value.trim();
}

function parsePrice(value, name) {
  if (value === undefined) return undefined;
  const text = parseSingleString(value, name);
  if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(text)) {
    throw new ProductQueryError(
      `${name} must be a non-negative amount with at most two decimal places.`
    );
  }
  const number = Number(text);
  if (!Number.isFinite(number) || number > 1_000_000_000) {
    throw new ProductQueryError(`${name} is outside the supported range.`);
  }
  return number;
}

function parseInteger(value, name, fallback, min, max) {
  if (value === undefined) return fallback;
  const text = parseSingleString(value, name);
  if (!/^\d+$/.test(text)) throw new ProductQueryError(`${name} must be an integer.`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new ProductQueryError(`${name} must be between ${min} and ${max}.`);
  }
  return number;
}

export function validateProductQuery(query) {
  for (const key of Object.keys(query)) {
    if (!ALLOWED_QUERY_FIELDS.has(key))
      throw new ProductQueryError(`Unsupported query parameter: ${key}.`);
  }

  const category =
    query.category === undefined ? undefined : parseSingleString(query.category, 'category');
  if (category !== undefined && !SLUG_PATTERN.test(category)) {
    throw new ProductQueryError('category must be a category slug.');
  }

  const search = query.search === undefined ? undefined : parseSingleString(query.search, 'search');
  if (search !== undefined && (search.length < 1 || search.length > 100)) {
    throw new ProductQueryError('search must contain between 1 and 100 characters.');
  }

  const minPrice = parsePrice(query.minPrice, 'minPrice');
  const maxPrice = parsePrice(query.maxPrice, 'maxPrice');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ProductQueryError('minPrice cannot be greater than maxPrice.');
  }

  const sort = query.sort === undefined ? 'featured' : parseSingleString(query.sort, 'sort');
  if (!Object.hasOwn(SORTS, sort)) {
    throw new ProductQueryError(`sort must be one of: ${Object.keys(SORTS).join(', ')}.`);
  }

  return {
    category,
    search,
    minPrice,
    maxPrice,
    sort,
    page: parseInteger(query.page, 'page', 1, 1, 1_000_000),
    limit: parseInteger(query.limit, 'limit', 20, 1, 100),
  };
}

function serializeProduct(product) {
  const record = product.toObject({ flattenMaps: true });
  const category = record.category && typeof record.category === 'object' ? record.category : null;
  const galleryImages = (record.images ?? []).map((image) => image.url);
  const result = {
    id: record._id.toString(),
    sku: record.sku,
    slug: record.slug,
    name: record.name,
    description: record.description,
    price: record.price,
    category: category?.name ?? '',
    categorySlug: category?.slug ?? '',
    subcategory: record.subcategory,
    image: galleryImages[0] ?? '',
    imageAlt: record.images?.[0]?.altText ?? record.name,
    galleryImages,
    sizes: record.sizes ?? [],
    colors: (record.colours ?? []).map(({ name, hex }) => ({
      name,
      ...(hex ? { hex } : {}),
    })),
    variants: (record.variants ?? []).map((variant) => ({
      sku: variant.sku,
      size: variant.size,
      color: variant.colour,
      stock: Math.max(0, variant.stock - (variant.reservedStock ?? 0)),
    })),
    specifications: Object.fromEntries(
      (record.specifications ?? []).map(({ name, value }) => [name, value])
    ),
    badge: record.badge,
    isFeatured: record.isFeatured,
    isBestseller: record.isBestseller,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
  if (record.oldPrice !== undefined) result.oldPrice = record.oldPrice;
  if (!record.variants?.length)
    result.stock = Math.max(0, record.stock - (record.reservedStock ?? 0));
  return result;
}

function serializeCategory(category) {
  return {
    id: category._id.toString(),
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
    displayOrder: category.displayOrder,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

async function activeCategoryIds() {
  return Category.find({ status: 'active' }).distinct('_id');
}

export async function listProducts(query = {}) {
  const filters = validateProductQuery(query);
  const categoryIds = await activeCategoryIds();
  const conditions = [{ status: 'active' }, { category: { $in: categoryIds } }];

  if (filters.category) {
    const category = await Category.findOne({
      slug: filters.category,
      status: 'active',
    }).select('_id');
    if (!category) {
      return {
        items: [],
        pagination: {
          page: filters.page,
          limit: filters.limit,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      };
    }
    conditions.push({ category: category._id });
  }
  if (filters.search) {
    const searchPattern = new RegExp(escapeRegex(filters.search), 'i');
    conditions.push({
      $or: [{ name: searchPattern }, { description: searchPattern }, { sku: searchPattern }],
    });
  }
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    const price = {};
    if (filters.minPrice !== undefined) price.$gte = filters.minPrice;
    if (filters.maxPrice !== undefined) price.$lte = filters.maxPrice;
    conditions.push({ price });
  }

  const filter = { $and: conditions };
  const skip = (filters.page - 1) * filters.limit;
  const sort = SORTS[filters.sort];

  const [documents, total] = await Promise.all([
    Product.find(filter)
      .select('-__v')
      .populate({
        path: 'category',
        select: 'name slug',
        match: { status: 'active' },
      })
      .sort(sort)
      .skip(skip)
      .limit(filters.limit),
    Product.countDocuments(filter),
  ]);
  const items = documents.filter((product) => product.category).map(serializeProduct);
  const totalPages = Math.ceil(total / filters.limit);

  return {
    items,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages,
      hasNextPage: filters.page < totalPages,
      hasPreviousPage: filters.page > 1 && total > 0,
    },
  };
}

async function findPublicProduct(condition) {
  const categoryIds = await activeCategoryIds();
  const product = await Product.findOne({
    status: 'active',
    category: { $in: categoryIds },
    ...condition,
  })
    .select('-__v')
    .populate({
      path: 'category',
      select: 'name slug',
      match: { status: 'active' },
    });
  if (!product || !product.category) throw new ProductNotFoundError();
  return serializeProduct(product);
}

export async function getProductById(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ProductQueryError('Product id must be a valid identifier.', 'INVALID_PRODUCT_ID');
  }
  return findPublicProduct({ _id: id });
}

export async function getProductBySlug(slug) {
  if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) {
    throw new ProductQueryError('Product slug is invalid.', 'INVALID_PRODUCT_SLUG');
  }
  return findPublicProduct({ slug });
}

export async function listCategories() {
  const categories = await Category.find({ status: 'active' })
    .select('-__v')
    .sort({ displayOrder: 1, name: 1, _id: 1 });
  return categories.map(serializeCategory);
}
