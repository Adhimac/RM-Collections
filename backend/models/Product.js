import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const isValidImageLocation = (value) =>
  /^https?:\/\/\S+$/i.test(value) || /^\/(?!\/).*\S*$/.test(value);

const imageSchema = new Schema(
  {
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: isValidImageLocation,
        message: 'Image must be an HTTP(S) URL or a root-relative path.',
      },
    },
    altText: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const colourSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    hex: { type: String, trim: true, uppercase: true, match: /^#[0-9A-F]{6}$/ },
  },
  { _id: false }
);

const variantSchema = new Schema(
  {
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80,
    },
    size: { type: String, trim: true, maxlength: 40 },
    colour: { type: String, trim: true, maxlength: 60 },
    stock: {
      type: Number,
      required: true,
      min: 0,
      max: 1_000_000_000,
      validate: Number.isInteger,
    },
    reservedStock: { type: Number, min: 0, default: 0, validate: Number.isInteger },
  },
  { _id: false }
);

const specificationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    value: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const productSchema = new Schema(
  {
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 1,
      maxlength: 80,
      unique: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 160,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      unique: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 160,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10_000,
    },
    price: { type: Number, required: true, min: 0, max: 1_000_000_000 },
    oldPrice: { type: Number, min: 0, max: 1_000_000_000, default: undefined },
    images: { type: [imageSchema], default: [] },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    subcategory: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
    sizes: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
    colours: { type: [colourSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    stock: {
      type: Number,
      min: 0,
      max: 1_000_000_000,
      validate: Number.isInteger,
      required() {
        return this.variants.length === 0;
      },
    },
    reservedStock: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    specifications: { type: [specificationSchema], default: [] },
    badge: { type: String, trim: true, maxlength: 50, default: undefined },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    isFeatured: { type: Boolean, default: false, required: true },
    isBestseller: { type: Boolean, default: false, required: true },
  },
  { timestamps: true, versionKey: false }
);

productSchema.path('oldPrice').validate(function validateOldPrice(value) {
  return value === undefined || value > this.price;
}, 'Original price must be greater than the current price.');

productSchema
  .path('images')
  .validate((images) => images.length <= 20, 'A product can have at most 20 images.');
productSchema
  .path('sizes')
  .validate(
    (sizes) => new Set(sizes.map((size) => size.toLowerCase())).size === sizes.length,
    'Product sizes must be unique.'
  );
productSchema.path('variants').validate(function validateVariants(variants) {
  const skus = variants.map((variant) => variant.sku.toUpperCase());
  const combinations = variants.map((variant) =>
    `${variant.size ?? ''}\u0000${variant.colour ?? ''}`.toLowerCase()
  );
  return (
    new Set(skus).size === skus.length &&
    new Set(combinations).size === combinations.length &&
    skus.every((sku) => sku !== this.sku?.toUpperCase())
  );
}, 'Variant SKUs and size/colour combinations must be unique within a product.');
productSchema.path('specifications').validate((specifications) => {
  const names = specifications.map((item) => item.name.toLowerCase());
  return new Set(names).size === names.length;
}, 'Specification names must be unique within a product.');

productSchema.pre('validate', function validateInventoryShape() {
  if (this.reservedStock > (this.stock ?? 0)) {
    this.invalidate('reservedStock', 'Reserved stock cannot exceed on-hand stock.');
  }
  for (const variant of this.variants) {
    if (variant.reservedStock > variant.stock) {
      this.invalidate('variants', 'Reserved variant stock cannot exceed on-hand variant stock.');
    }
  }
  if (this.variants.length > 0 && this.stock !== undefined) {
    this.invalidate(
      'stock',
      'Product-level stock must be omitted when variants have their own stock.'
    );
  }
  if (
    this.variants.length > 0 &&
    this.variants.some((variant) => !variant.size && !variant.colour)
  ) {
    this.invalidate('variants', 'Each variant must identify at least a size or colour.');
  }
});

productSchema.index({ status: 1, category: 1, createdAt: -1 });
productSchema.index({ status: 1, category: 1, price: 1 });
productSchema.index({ status: 1, isFeatured: 1, createdAt: -1 });
productSchema.index({ status: 1, isBestseller: 1, createdAt: -1 });
productSchema.index({ 'variants.sku': 1 }, { unique: true, sparse: true });
const Product = models.Product || model('Product', productSchema);

export default Product;
