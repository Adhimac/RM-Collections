import { issueCheckoutAuthorization } from './checkoutAuthorizationService.js';
import { validateIndiaAddress } from './orderService.js';

const TOP_LEVEL_FIELDS = new Set(['fullName', 'mobileNumber', 'email', 'deliveryAddress']);
const ADDRESS_FIELDS = new Set(['address', 'locality', 'city', 'district', 'state', 'pinCode']);

export class GuestCheckoutError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'GuestCheckoutError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function assertObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new GuestCheckoutError(`${name} must be an object.`, 'INVALID_REQUEST');
  }
}

function normalizeMobile(value) {
  if (typeof value !== 'string') {
    throw new GuestCheckoutError('Enter a valid Indian mobile number.', 'INVALID_MOBILE');
  }
  const compact = value.trim().replace(/[\s()-]/g, '');
  const digits = compact.startsWith('+91') ? compact.slice(3) : compact;
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new GuestCheckoutError('Enter a valid 10-digit Indian mobile number.', 'INVALID_MOBILE');
  }
  return `+91${digits}`;
}

export function validateGuestCheckout(body) {
  assertObject(body, 'Request body');
  if (Object.keys(body).some((field) => !TOP_LEVEL_FIELDS.has(field))) {
    throw new GuestCheckoutError('Request body contains an unsupported field.', 'INVALID_REQUEST');
  }
  if (
    typeof body.fullName !== 'string' ||
    !body.fullName.trim() ||
    body.fullName.trim().length > 120
  ) {
    throw new GuestCheckoutError('Enter your name (up to 120 characters).', 'INVALID_NAME');
  }
  const mobileNumber = normalizeMobile(body.mobileNumber);
  let email;
  if (body.email !== undefined && body.email !== null && body.email !== '') {
    if (
      typeof body.email !== 'string' ||
      body.email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
    ) {
      throw new GuestCheckoutError('Enter a valid email address or leave it empty.', 'INVALID_EMAIL');
    }
    email = body.email.trim().toLowerCase();
  }

  assertObject(body.deliveryAddress, 'Delivery address');
  if (Object.keys(body.deliveryAddress).some((field) => !ADDRESS_FIELDS.has(field))) {
    throw new GuestCheckoutError('Delivery address contains an unsupported field.', 'INVALID_ADDRESS');
  }
  const source = body.deliveryAddress;
  const required = ['address', 'locality', 'city', 'district', 'state', 'pinCode'];
  if (required.some((field) => typeof source[field] !== 'string' || !source[field].trim())) {
    throw new GuestCheckoutError('Complete all required delivery address fields.', 'INVALID_ADDRESS');
  }
  const address = {
    houseNameOrAddress: source.address.trim(),
    locality: source.locality.trim(),
    city: source.city.trim(),
    district: source.district.trim(),
    state: source.state.trim(),
    pinCode: source.pinCode.trim(),
    countryCode: 'IN',
  };
  try {
    validateIndiaAddress(address);
  } catch (error) {
    throw new GuestCheckoutError(error.message, error.code || 'INVALID_ADDRESS', error.statusCode || 400);
  }

  return {
    name: body.fullName.trim(),
    mobileNumber,
    ...(email ? { email } : {}),
    deliveryAddress: address,
  };
}

export async function authorizeGuestCheckout(body) {
  const guestDetails = validateGuestCheckout(body);
  return issueCheckoutAuthorization(guestDetails);
}
