import mongoose from 'mongoose';
import Customer from '../models/Customer.js';

const PROFILE_FIELDS = new Set(['fullName', 'email']);
const ADDRESS_FIELDS = new Set([
  'houseNameOrAddress',
  'locality',
  'city',
  'district',
  'state',
  'pinCode',
  'label',
  'isDefault',
]);

export class CustomerServiceError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'CustomerServiceError';
    this.code = code;
  }
}

function normalizeMobileNumber(value) {
  if (typeof value !== 'string') {
    throw new CustomerServiceError('A valid mobile number is required.', 'INVALID_MOBILE');
  }
  const trimmed = value.trim();
  const normalized = `${trimmed.startsWith('+') ? '+' : ''}${trimmed.replace(/\D/g, '')}`;
  if (!/^\+?\d{7,15}$/.test(normalized)) {
    throw new CustomerServiceError('Mobile number must contain 7 to 15 digits, with an optional leading +.', 'INVALID_MOBILE');
  }
  return normalized;
}

function assertObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CustomerServiceError(`${name} must be an object.`, 'INVALID_INPUT');
  }
}

function pickAllowedFields(value, allowedFields, name) {
  assertObject(value, name);
  const entries = Object.entries(value);
  const disallowed = entries.find(([key]) => !allowedFields.has(key));
  if (disallowed) {
    throw new CustomerServiceError(`Field "${disallowed[0]}" cannot be changed here.`, 'INVALID_INPUT');
  }
  if (entries.length === 0) {
    throw new CustomerServiceError(`${name} must include at least one field.`, 'INVALID_INPUT');
  }
  return Object.fromEntries(entries);
}

function assertObjectId(value, name) {
  if (!mongoose.isValidObjectId(value)) {
    throw new CustomerServiceError(`${name} is invalid.`, 'INVALID_ID');
  }
}

async function getCustomerOrThrow(customerId) {
  assertObjectId(customerId, 'Customer ID');
  const customer = await Customer.findById(customerId);
  if (!customer) {
    throw new CustomerServiceError('Customer was not found.', 'CUSTOMER_NOT_FOUND');
  }
  return customer;
}

function getAddressOrThrow(customer, addressId) {
  assertObjectId(addressId, 'Address ID');
  const address = customer.deliveryAddresses.id(addressId);
  if (!address) {
    throw new CustomerServiceError('Delivery address was not found.', 'ADDRESS_NOT_FOUND');
  }
  return address;
}

function clearDefaultAddresses(customer, exceptAddressId) {
  for (const address of customer.deliveryAddresses) {
    if (!exceptAddressId || !address._id.equals(exceptAddressId)) {
      address.isDefault = false;
    }
  }
}

function handleDuplicateMobile(error) {
  if (error?.code === 11000 && (error.keyPattern?.mobileNumber || error.keyValue?.mobileNumber)) {
    throw new CustomerServiceError('A customer with this mobile number already exists.', 'DUPLICATE_MOBILE');
  }
  throw error;
}

export async function findCustomerByMobile(mobileNumber) {
  return Customer.findOne({ mobileNumber: normalizeMobileNumber(mobileNumber) });
}

export async function createCustomer(customerData) {
  assertObject(customerData, 'Customer data');
  const allowedFields = new Set(['fullName', 'mobileNumber', 'email', 'deliveryAddresses']);
  const data = pickAllowedFields(customerData, allowedFields, 'Customer data');
  if (!Object.hasOwn(data, 'fullName') || !Object.hasOwn(data, 'mobileNumber')) {
    throw new CustomerServiceError('Full name and mobile number are required.', 'INVALID_INPUT');
  }
  data.mobileNumber = normalizeMobileNumber(data.mobileNumber);
  try {
    return await Customer.create(data);
  } catch (error) {
    handleDuplicateMobile(error);
  }
}

export async function updateCustomerProfile(customerId, updateData) {
  const customer = await getCustomerOrThrow(customerId);
  const data = pickAllowedFields(updateData, PROFILE_FIELDS, 'Profile update');
  Object.assign(customer, data);
  await customer.save();
  return customer;
}

export async function addDeliveryAddress(customerId, addressData) {
  const customer = await getCustomerOrThrow(customerId);
  const data = pickAllowedFields(addressData, ADDRESS_FIELDS, 'Address data');
  if (data.isDefault === true) clearDefaultAddresses(customer);
  customer.deliveryAddresses.push(data);
  await customer.save();
  return customer.deliveryAddresses[customer.deliveryAddresses.length - 1];
}

export async function updateDeliveryAddress(customerId, addressId, addressData) {
  const customer = await getCustomerOrThrow(customerId);
  const address = getAddressOrThrow(customer, addressId);
  const data = pickAllowedFields(addressData, ADDRESS_FIELDS, 'Address update');
  if (data.isDefault === true) clearDefaultAddresses(customer, address._id);
  Object.assign(address, data);
  await customer.save();
  return address;
}

export async function deleteDeliveryAddress(customerId, addressId) {
  const customer = await getCustomerOrThrow(customerId);
  const address = getAddressOrThrow(customer, addressId);
  address.deleteOne();
  await customer.save();
  return customer;
}

export async function setDefaultAddress(customerId, addressId) {
  const customer = await getCustomerOrThrow(customerId);
  const address = getAddressOrThrow(customer, addressId);
  clearDefaultAddresses(customer, address._id);
  address.isDefault = true;
  await customer.save();
  return address;
}
