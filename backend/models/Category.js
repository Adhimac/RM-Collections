import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;
const isValidImageLocation = (value) =>
  value === '' || /^https?:\/\/\S+$/i.test(value) || /^\/(?!\/).*\S*$/.test(value);

const categorySchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 120,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      unique: true,
    },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    image: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: '',
      validate: {
        validator: isValidImageLocation,
        message: 'Image must be an HTTP(S) URL or a root-relative path.',
      },
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    displayOrder: {
      type: Number,
      min: 0,
      max: 1_000_000,
      default: 0,
      required: true,
    },
  },
  { timestamps: true, versionKey: false }
);

categorySchema.index({ status: 1, displayOrder: 1, name: 1 });

const Category = models.Category || model('Category', categorySchema);

export default Category;
