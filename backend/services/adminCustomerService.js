import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';

const PAGE_MAX = 1_000_000;
const LIMIT_MAX = 100;
const CUSTOMER_STATUSES = new Set(['active', 'inactive']);
const CUSTOMER_QUERY_FIELDS = new Set(['page', 'limit', 'search', 'status']);
const ORDER_QUERY_FIELDS = new Set(['page', 'limit']);

export class AdminCustomerError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AdminCustomerError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function parseInteger(value, fallback, field, maximum) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value))
    throw new AdminCustomerError(`${field} must be a positive integer.`, 'INVALID_QUERY');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum)
    throw new AdminCustomerError(`${field} is outside the supported range.`, 'INVALID_QUERY');
  return parsed;
}

function parsePagination(query, allowedFields) {
  if (
    !query ||
    typeof query !== 'object' ||
    Array.isArray(query) ||
    Object.keys(query).some((field) => !allowedFields.has(field))
  )
    throw new AdminCustomerError('Unsupported customer query parameter.', 'INVALID_QUERY');
  return {
    page: parseInteger(query.page, 1, 'page', PAGE_MAX),
    limit: parseInteger(query.limit, 20, 'limit', LIMIT_MAX),
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizedMobilePrefix(search) {
  const compact = search.trim().replace(/[\s()-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  const digits = compact.replace(/\D/g, '');
  if (digits.length < 3) return null;
  // Customer writes normalize punctuation and keep an optional country prefix.
  // Permit searches using either a local number or a country-prefixed number.
  const countryPrefix = digits.startsWith('91') ? '' : '(?:\\+?91)?';
  return new RegExp(`^${countryPrefix}\\+?${escapeRegExp(digits)}`, 'i');
}

function serializeAddress(address) {
  return {
    id: address._id?.toString(),
    houseNameOrAddress: address.houseNameOrAddress,
    locality: address.locality,
    city: address.city,
    district: address.district,
    state: address.state,
    pinCode: address.pinCode,
    ...(address.label ? { label: address.label } : {}),
    isDefault: Boolean(address.isDefault),
  };
}

function serializeCustomer(customer, { includeAddresses = false } = {}) {
  return {
    id: customer._id.toString(),
    fullName: customer.fullName,
    mobileNumber: customer.mobileNumber,
    ...(customer.email ? { email: customer.email } : {}),
    accountStatus: customer.accountStatus,
    ...(includeAddresses
      ? { deliveryAddresses: (customer.deliveryAddresses || []).map(serializeAddress) }
      : {}),
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

function buildCustomerFilter(query) {
  const filter = {};
  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !CUSTOMER_STATUSES.has(query.status))
      throw new AdminCustomerError('Customer status is invalid.', 'INVALID_QUERY');
    filter.accountStatus = query.status;
  }
  if (query.search !== undefined) {
    if (typeof query.search !== 'string' || !query.search.trim() || query.search.trim().length > 100)
      throw new AdminCustomerError('Search must contain 1 to 100 characters.', 'INVALID_QUERY');
    const search = query.search.trim();
    const mobilePrefix = normalizedMobilePrefix(search);
    filter.$or = [
      { fullName: new RegExp(escapeRegExp(search), 'i') },
      { email: new RegExp(escapeRegExp(search), 'i') },
      ...(mobilePrefix ? [{ mobileNumber: mobilePrefix }] : []),
    ];
  }
  return filter;
}

function paginationResult(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function listAdminCustomers(query = {}) {
  const { page, limit } = parsePagination(query, CUSTOMER_QUERY_FIELDS);
  const filter = buildCustomerFilter(query);
  const [customers, total] = await Promise.all([
    Customer.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Customer.countDocuments(filter),
  ]);
  return {
    items: customers.map((customer) => serializeCustomer(customer)),
    pagination: paginationResult(page, limit, total),
  };
}

function assertCustomerId(customerId) {
  if (!mongoose.isValidObjectId(customerId))
    throw new AdminCustomerError('Customer ID is invalid.', 'INVALID_CUSTOMER_ID');
}

async function findCustomer(customerId, selection = '') {
  assertCustomerId(customerId);
  let query = Customer.findById(customerId);
  if (selection) query = query.select(selection);
  const customer = await query.lean();
  if (!customer)
    throw new AdminCustomerError('Customer was not found.', 'CUSTOMER_NOT_FOUND', 404);
  return customer;
}

export async function getAdminCustomer(customerId) {
  const customer = await findCustomer(customerId);
  return serializeCustomer(customer, { includeAddresses: true });
}

function serializeOrderSummary(order) {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    total: order.payableAmount,
    currency: order.currency,
    paymentStatus: order.paymentStatus,
    status: order.status,
    itemSummary: (order.items || []).map((item) => ({
      name: item.productName,
      quantity: item.quantity,
      sku: item.sku,
    })),
  };
}

export async function listAdminCustomerOrders(customerId, query = {}) {
  assertCustomerId(customerId);
  const { page, limit } = parsePagination(query, ORDER_QUERY_FIELDS);
  await findCustomer(customerId, '_id');
  const filter = { customer: new mongoose.Types.ObjectId(customerId) };
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);
  return {
    items: orders.map(serializeOrderSummary),
    pagination: paginationResult(page, limit, total),
  };
}
