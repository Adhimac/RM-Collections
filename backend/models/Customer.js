import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const addressSchema = new Schema(
  {
    houseNameOrAddress: {
      type: String,
      required: [true, 'House name or address is required.'],
      trim: true,
    },
    locality: { type: String, required: [true, 'Locality is required.'], trim: true },
    city: { type: String, required: [true, 'City is required.'], trim: true },
    district: { type: String, required: [true, 'District is required.'], trim: true },
    state: { type: String, required: [true, 'State is required.'], trim: true },
    pinCode: {
      type: String,
      required: [true, 'PIN code is required.'],
      match: [/^\d{6}$/, 'PIN code must contain exactly six digits.'],
      trim: true,
    },
    label: { type: String, trim: true, maxlength: [40, 'Address label is too long.'] },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const customerSchema = new Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      minlength: [1, 'Full name cannot be empty.'],
      maxlength: [120, 'Full name is too long.'],
    },
    mobileNumber: {
      type: String,
      required: [true, 'Mobile number is required.'],
      trim: true,
      validate: {
        validator(value) {
          return /^\+?\d{7,15}$/.test(value);
        },
        message: 'Mobile number must contain 7 to 15 digits, with an optional leading +.',
      },
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email address is invalid.'],
    },
    deliveryAddresses: { type: [addressSchema], default: [] },
    accountStatus: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
  },
  { timestamps: true }
);

// Store formatting variants consistently while retaining an explicit country prefix.
customerSchema.pre('validate', function normalizeMobileNumber() {
  if (typeof this.mobileNumber === 'string') {
    const trimmed = this.mobileNumber.trim();
    const hasPlusPrefix = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D/g, '');
    this.mobileNumber = `${hasPlusPrefix ? '+' : ''}${digits}`;
  }
});

customerSchema.index({ mobileNumber: 1 }, { unique: true });

const Customer = models.Customer || model('Customer', customerSchema);

export { addressSchema };
export default Customer;
