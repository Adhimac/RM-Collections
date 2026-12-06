import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const adminSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      unique: true,
    },
    name: { type: String, trim: true, maxlength: 120, default: '' },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', required: true },
  },
  { timestamps: true, versionKey: false }
);

adminSchema.index({ status: 1, email: 1 });

const Admin = models.Admin || model('Admin', adminSchema);

export default Admin;
