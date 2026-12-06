import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Admin from '../models/Admin.js';

const BCRYPT_ROUNDS = 12;
const TOKEN_TTL_SECONDS = 8 * 60 * 60;
const TOKEN_ISSUER = 'rose-mariya-admin';
const TOKEN_AUDIENCE = 'rose-mariya-admin-api';
const EXAMPLE_SECRET = 'replace-with-a-long-random-secret-before-use';

export class AdminAuthError extends Error {
  constructor(message, code, statusCode = 401) {
    super(message);
    this.name = 'AdminAuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new AdminAuthError(
      'A valid email and password are required.',
      'INVALID_CREDENTIALS',
      400
    );
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminAuthError('A valid email address is required.', 'INVALID_EMAIL', 400);
  }
  return email;
}

function assertPassword(value, { requireStrong = false } = {}) {
  if (typeof value !== 'string') {
    throw new AdminAuthError(
      'A valid email and password are required.',
      'INVALID_CREDENTIALS',
      400
    );
  }
  const bytes = Buffer.byteLength(value, 'utf8');
  if (bytes < 12 || bytes > 72) {
    throw new AdminAuthError(
      'Password must contain 12 to 72 UTF-8 bytes.',
      'INVALID_PASSWORD',
      400
    );
  }
  if (
    requireStrong &&
    !(/[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value))
  ) {
    throw new AdminAuthError(
      'Initial admin password must include uppercase, lowercase, numeric, and symbol characters.',
      'WEAK_PASSWORD',
      400
    );
  }
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32 ||
    new Set(secret).size < 12 ||
    secret === EXAMPLE_SECRET ||
    /^(change-me|changeme|secret|password|replace|your|example)/i.test(secret)
  ) {
    throw new AdminAuthError(
      'Admin authentication is not configured. Set JWT_SECRET to a strong random value of at least 32 bytes.',
      'JWT_CONFIGURATION_ERROR',
      500
    );
  }
  return secret;
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

function sign(payload) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const content = `${header}.${body}`;
  const signature = createHmac('sha256', getJwtSecret()).update(content).digest('base64url');
  return `${content}.${signature}`;
}

export function verifyAdminToken(token) {
  if (typeof token !== 'string') {
    throw new AdminAuthError('A valid admin token is required.', 'INVALID_TOKEN');
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new AdminAuthError('A valid admin token is required.', 'INVALID_TOKEN');
  }

  const content = `${parts[0]}.${parts[1]}`;
  const expected = createHmac('sha256', getJwtSecret()).update(content).digest();
  const received = Buffer.from(parts[2], 'base64url');
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new AdminAuthError('Admin token is invalid or expired.', 'INVALID_TOKEN');
  }

  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new AdminAuthError('A valid admin token is required.', 'INVALID_TOKEN');
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    header.alg !== 'HS256' ||
    header.typ !== 'JWT' ||
    payload.iss !== TOKEN_ISSUER ||
    payload.aud !== TOKEN_AUDIENCE ||
    typeof payload.sub !== 'string' ||
    !mongoose.isValidObjectId(payload.sub) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp) ||
    payload.iat > now + 60 ||
    payload.exp <= now ||
    payload.exp - payload.iat > TOKEN_TTL_SECONDS
  ) {
    throw new AdminAuthError('Admin token is invalid or expired.', 'INVALID_TOKEN');
  }
  return { adminId: payload.sub };
}

function toSafeAdmin(admin) {
  return {
    id: admin._id.toString(),
    email: admin.email,
    name: admin.name,
    status: admin.status,
  };
}

export async function provisionInitialAdmin({ email, password, name = '' }) {
  getJwtSecret();
  const normalizedEmail = normalizeEmail(email);
  assertPassword(password, { requireStrong: true });
  if (typeof name !== 'string' || name.trim().length > 120) {
    throw new AdminAuthError('Admin name must be at most 120 characters.', 'INVALID_NAME', 400);
  }

  const existing = await Admin.findOne({ email: normalizedEmail }).select('_id');
  if (existing) return { created: false };

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    await Admin.create({ email: normalizedEmail, name: name.trim(), passwordHash });
    return { created: true };
  } catch (error) {
    if (error?.code === 11000) return { created: false };
    throw error;
  }
}

export async function loginAdmin({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  assertPassword(password);
  const admin = await Admin.findOne({ email: normalizedEmail, status: 'active' }).select(
    '+passwordHash'
  );
  const valid = admin ? await bcrypt.compare(password, admin.passwordHash) : false;
  if (!valid) {
    throw new AdminAuthError('Email or password is incorrect.', 'INVALID_CREDENTIALS', 401);
  }

  const now = Math.floor(Date.now() / 1000);
  const token = sign({
    sub: admin._id.toString(),
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  });
  return { token, expiresIn: TOKEN_TTL_SECONDS, admin: toSafeAdmin(admin) };
}

export async function getActiveAdmin(adminId) {
  if (!mongoose.isValidObjectId(adminId)) {
    throw new AdminAuthError('Admin token is invalid or expired.', 'INVALID_TOKEN');
  }
  const admin = await Admin.findOne({ _id: adminId, status: 'active' }).select(
    '_id email name status'
  );
  if (!admin) throw new AdminAuthError('Admin account is unavailable.', 'ADMIN_UNAVAILABLE', 401);
  return toSafeAdmin(admin);
}
