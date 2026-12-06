import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Admin from '../models/Admin.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import adminRoutes from '../routes/adminRoutes.js';

const priorJwtSecret = process.env.JWT_SECRET;
const jwtSecret = 'customer-management-test-signing-secret-604b7d12';
const original = {
  adminFindOne: Admin.findOne,
  customerFind: Customer.find,
  customerFindById: Customer.findById,
  customerCountDocuments: Customer.countDocuments,
  orderFind: Order.find,
  orderCountDocuments: Order.countDocuments,
};
const customerIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const customerRecords = [
  {
    _id: customerIds[0],
    fullName: 'Rose Guest Contact',
    mobileNumber: '+919876543210',
    email: 'rose@example.test',
    accountStatus: 'active',
    deliveryAddresses: [{
      _id: new mongoose.Types.ObjectId(),
      houseNameOrAddress: '12 Garden Road',
      locality: 'Fort Kochi',
      city: 'Kochi',
      district: 'Ernakulam',
      state: 'Kerala',
      pinCode: '682001',
      label: 'Home',
      isDefault: true,
    }],
    createdAt: new Date('2026-01-10T10:00:00.000Z'),
    updatedAt: new Date('2026-01-11T10:00:00.000Z'),
    passwordHash: 'must-not-be-returned',
    authToken: 'must-not-be-returned',
  },
  {
    _id: customerIds[1],
    fullName: 'Rose Mariya Customer',
    mobileNumber: '9876543211',
    email: 'customer@example.test',
    accountStatus: 'active',
    deliveryAddresses: [],
    createdAt: new Date('2026-01-12T10:00:00.000Z'),
    updatedAt: new Date('2026-01-12T10:00:00.000Z'),
  },
  {
    _id: customerIds[2],
    fullName: 'Inactive Customer',
    mobileNumber: '+919876543212',
    accountStatus: 'inactive',
    deliveryAddresses: [],
    createdAt: new Date('2026-01-13T10:00:00.000Z'),
    updatedAt: new Date('2026-01-13T10:00:00.000Z'),
  },
];
const orderRecords = [
  {
    _id: new mongoose.Types.ObjectId(),
    customer: customerIds[0],
    orderNumber: 'RM20260110ABCDEF012345',
    createdAt: new Date('2026-01-14T10:00:00.000Z'),
    payableAmount: 250,
    currency: 'INR',
    paymentStatus: 'paid',
    status: 'confirmed',
    items: [{ productName: 'Rose Dress', quantity: 2, sku: 'RD-01' }],
    customerSnapshot: { mobileNumber: '+919876543210' },
  },
  {
    _id: new mongoose.Types.ObjectId(),
    // A guest order shares the phone number in its snapshot but has no customer ref.
    orderNumber: 'RM20260110FEDCBA012345',
    createdAt: new Date('2026-01-15T10:00:00.000Z'),
    payableAmount: 250,
    currency: 'INR',
    paymentStatus: 'pending',
    status: 'pending_payment',
    items: [{ productName: 'Guest Dress', quantity: 1, sku: 'GD-01' }],
    customerSnapshot: { mobileNumber: '+919876543210' },
  },
];

let server;
let baseUrl;

function makeQuery(resolve) {
  let offset = 0;
  let limit = Number.MAX_SAFE_INTEGER;
  const query = {
    sort() { return this; },
    skip(value) { offset = value; return this; },
    limit(value) { limit = value; return this; },
    select() { return this; },
    lean: async () => resolve(offset, limit),
  };
  return query;
}

function customerMatches(customer, filter) {
  if (filter.accountStatus && customer.accountStatus !== filter.accountStatus) return false;
  if (!filter.$or) return true;
  return filter.$or.some((condition) => {
    const [field, pattern] = Object.entries(condition)[0];
    return pattern.test(String(customer[field] || ''));
  });
}

function issueAdminToken() {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: new mongoose.Types.ObjectId().toString(),
    iss: 'rose-mariya-admin',
    aud: 'rose-mariya-admin-api',
    iat: now,
    exp: now + 3600,
  });
  const content = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret).update(content).digest('base64url');
  return `${content}.${signature}`;
}

async function request(path, token) {
  return fetch(`${baseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

before(async () => {
  process.env.JWT_SECRET = jwtSecret;
  const adminId = new mongoose.Types.ObjectId();
  Admin.findOne = () => ({
    select: async () => ({
      _id: adminId,
      email: 'admin@example.test',
      name: 'Test Admin',
      status: 'active',
    }),
  });
  Customer.find = (filter) => makeQuery((offset, limit) =>
    customerRecords.filter((customer) => customerMatches(customer, filter)).slice(offset, offset + limit)
  );
  Customer.countDocuments = async (filter) =>
    customerRecords.filter((customer) => customerMatches(customer, filter)).length;
  Customer.findById = (id) => makeQuery(async () =>
    customerRecords.find((customer) => customer._id.toString() === id.toString()) || null
  );
  Order.find = (filter) => makeQuery((offset, limit) =>
    orderRecords
      .filter((order) => order.customer?.toString() === filter.customer.toString())
      .slice(offset, offset + limit)
  );
  Order.countDocuments = async (filter) =>
    orderRecords.filter((order) => order.customer?.toString() === filter.customer.toString()).length;

  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  Admin.findOne = original.adminFindOne;
  Customer.find = original.customerFind;
  Customer.findById = original.customerFindById;
  Customer.countDocuments = original.customerCountDocuments;
  Order.find = original.orderFind;
  Order.countDocuments = original.orderCountDocuments;
  if (priorJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = priorJwtSecret;
});

describe('authenticated admin customer APIs', () => {
  it('requires admin authentication for list, detail, and order history', async () => {
    for (const path of [
      '/api/admin/customers',
      `/api/admin/customers/${customerIds[0]}`,
      `/api/admin/customers/${customerIds[0]}/orders`,
    ]) {
      const response = await request(path);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, 'AUTHENTICATION_REQUIRED');
    }
  });

  it('paginates customers and searches by name with account status filtering', async () => {
    const response = await request('/api/admin/customers?page=2&limit=1&search=Rose&status=active', issueAdminToken());
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.pagination.page, 2);
    assert.equal(result.pagination.limit, 1);
    assert.equal(result.pagination.total, 2);
    assert.equal(result.pagination.totalPages, 2);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].fullName, 'Rose Mariya Customer');
    assert.equal(result.items[0].deliveryAddresses, undefined);
    assert.equal(result.items[0].passwordHash, undefined);
  });

  it('searches using normalized mobile input and email', async () => {
    const token = issueAdminToken();
    const byMobile = await request('/api/admin/customers?search=%2B91%2098765-43210', token);
    assert.equal((await byMobile.json()).items[0].id, customerIds[0].toString());
    const byEmail = await request('/api/admin/customers?search=CUSTOMER%40EXAMPLE.TEST', token);
    assert.equal((await byEmail.json()).items[0].id, customerIds[1].toString());
  });

  it('filters inactive customer records', async () => {
    const response = await request('/api/admin/customers?status=inactive', issueAdminToken());
    const result = await response.json();
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].accountStatus, 'inactive');
    assert.equal(result.items[0].fullName, 'Inactive Customer');
  });

  it('validates pagination and customer status query values', async () => {
    const token = issueAdminToken();
    for (const query of ['page=0', 'limit=101', 'page=1&page=2', 'status=deleted', 'unexpected=x']) {
      const response = await request(`/api/admin/customers?${query}`, token);
      assert.equal(response.status, 400, query);
      assert.equal((await response.json()).error.code, 'INVALID_QUERY', query);
    }
  });

  it('returns limited customer details without inventing verification status', async () => {
    const response = await request(`/api/admin/customers/${customerIds[0]}`, issueAdminToken());
    assert.equal(response.status, 200);
    const { customer } = await response.json();
    assert.equal(customer.fullName, 'Rose Guest Contact');
    assert.equal(customer.mobileNumber, '+919876543210');
    assert.equal(customer.email, 'rose@example.test');
    assert.equal(customer.accountStatus, 'active');
    assert.equal(customer.deliveryAddresses.length, 1);
    assert.equal(customer.deliveryAddresses[0].pinCode, '682001');
    assert.equal(customer.passwordHash, undefined);
    assert.equal(customer.authToken, undefined);
    assert.equal(customer.mobileVerified, undefined);
    assert.equal(customer.verifiedMobile, undefined);
    assert.ok(customer.createdAt);
    assert.ok(customer.updatedAt);
  });

  it('rejects invalid and missing customer IDs', async () => {
    const token = issueAdminToken();
    const invalid = await request('/api/admin/customers/not-an-id', token);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'INVALID_CUSTOMER_ID');
    const missingId = new mongoose.Types.ObjectId().toString();
    const missing = await request(`/api/admin/customers/${missingId}`, token);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'CUSTOMER_NOT_FOUND');
  });

  it('paginates only historically linked orders and excludes matching guest snapshots', async () => {
    const response = await request(`/api/admin/customers/${customerIds[0]}/orders?page=1&limit=1`, issueAdminToken());
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.pagination.total, 1);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].orderNumber, 'RM20260110ABCDEF012345');
    assert.equal(result.items[0].total, 250);
    assert.equal(result.items[0].itemSummary[0].name, 'Rose Dress');
    assert.equal(result.items[0].itemSummary[0].quantity, 2);
    assert.equal(result.items[0].customerSnapshot, undefined);
    assert.equal(result.items.some((order) => order.orderNumber === 'RM20260110FEDCBA012345'), false);
  });

  it('validates order-history IDs and pagination', async () => {
    const token = issueAdminToken();
    const invalidId = await request('/api/admin/customers/invalid/orders', token);
    assert.equal(invalidId.status, 400);
    const invalidPage = await request(`/api/admin/customers/${customerIds[0]}/orders?page=1.5`, token);
    assert.equal(invalidPage.status, 400);
    assert.equal((await invalidPage.json()).error.code, 'INVALID_QUERY');
  });
});
