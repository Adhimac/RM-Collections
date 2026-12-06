import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import CheckoutSession from '../models/CheckoutSession.js';
import Order from '../models/Order.js';
import {
  checkoutAuthorizationTtlMs,
  hashCheckoutAuthorization,
  issueCheckoutAuthorization,
} from '../services/checkoutAuthorizationService.js';
import {
  assertCheckoutAuthorizationUsable,
  OrderError,
} from '../services/orderService.js';
import { GuestCheckoutError, validateGuestCheckout } from '../services/guestCheckoutService.js';
import { createRateLimit } from '../middleware/rateLimit.js';

const validGuest = {
  fullName: ' Rose Guest ',
  mobileNumber: '98765 43210',
  email: 'GUEST@EXAMPLE.COM',
  deliveryAddress: {
    address: '12 Market Road',
    locality: 'Fort Kochi',
    city: 'Kochi',
    district: 'Ernakulam',
    state: 'Kerala',
    pinCode: '682001',
  },
};

describe('OTP-free guest checkout validation', () => {
  it('normalizes details, treats contact values as guest snapshots, and uses short-lived authorization', () => {
    const guest = validateGuestCheckout(validGuest);
    assert.equal(guest.name, 'Rose Guest');
    assert.equal(guest.mobileNumber, '+919876543210');
    assert.equal(guest.email, 'guest@example.com');
    assert.equal(guest.deliveryAddress.countryCode, 'IN');
    assert.equal(checkoutAuthorizationTtlMs(), 30 * 60 * 1000);
    assert.equal(CheckoutSession.schema.path('tokenHash').options.select, false);
  });

  it('issues a high-entropy guest token while persisting only its hash and guest snapshots', async () => {
    const previousCreate = CheckoutSession.create;
    let persisted;
    CheckoutSession.create = async (record) => {
      persisted = record;
      return record;
    };
    try {
      const guestDetails = validateGuestCheckout(validGuest);
      const result = await issueCheckoutAuthorization(guestDetails);
      assert.match(result.checkoutAuthorization, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(persisted.tokenHash, hashCheckoutAuthorization(result.checkoutAuthorization));
      assert.notEqual(persisted.tokenHash, result.checkoutAuthorization);
      assert.equal(persisted.guestDetails.mobileNumber, '+919876543210');
      assert.equal(persisted.guestDetails.deliveryAddress.pinCode, '682001');
      assert.ok(result.checkoutAuthorizationExpiresAt.getTime() - Date.now() <= checkoutAuthorizationTtlMs());
    } finally {
      CheckoutSession.create = previousCreate;
    }
  });

  it('rejects invalid customer details, addresses, PIN codes, and client identity fields', () => {
    for (const body of [
      { ...validGuest, fullName: '  ' },
      { ...validGuest, mobileNumber: '12345' },
      { ...validGuest, email: 'not-an-email' },
      { ...validGuest, customerId: new mongoose.Types.ObjectId().toString() },
      { ...validGuest, deliveryAddress: { ...validGuest.deliveryAddress, pinCode: '123' } },
      { ...validGuest, deliveryAddress: { ...validGuest.deliveryAddress, state: 'Outside India' } },
    ]) {
      assert.throws(() => validateGuestCheckout(body), GuestCheckoutError);
    }
  });

  it('rejects invalid, expired, and already-consumed checkout authorizations', () => {
    assert.throws(() => assertCheckoutAuthorizationUsable(null), (error) =>
      error instanceof OrderError && error.code === 'CHECKOUT_AUTHORIZATION_INVALID'
    );
    assert.throws(
      () => assertCheckoutAuthorizationUsable({ expiresAt: new Date(0), consumedAt: null }),
      (error) => error instanceof OrderError && error.code === 'CHECKOUT_AUTHORIZATION_EXPIRED'
    );
    assert.throws(
      () => assertCheckoutAuthorizationUsable({ expiresAt: new Date(Date.now() + 60_000), consumedAt: new Date() }),
      (error) => error instanceof OrderError && error.code === 'CHECKOUT_AUTHORIZATION_USED'
    );
    assert.doesNotThrow(() =>
      assertCheckoutAuthorizationUsable({ expiresAt: new Date(Date.now() + 60_000), consumedAt: null })
    );
  });

  it('rate-limits guest authorization and order creation requests by client IP', () => {
    const limit = createRateLimit({ windowMs: 60_000, maxRequests: 1, code: 'TEST_RATE_LIMIT' });
    const makeResponse = () => ({
      headers: {},
      statusCode: 200,
      set(key, value) { this.headers[key] = value; return this; },
      status(value) { this.statusCode = value; return this; },
      json(value) { this.payload = value; return this; },
    });
    let passed = 0;
    const request = { ip: `test-${Math.random()}` };
    limit(request, makeResponse(), () => { passed += 1; });
    const blocked = makeResponse();
    limit(request, blocked, () => { passed += 1; });
    assert.equal(passed, 1);
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.payload.error.code, 'TEST_RATE_LIMIT');
    assert.ok(blocked.headers['Retry-After']);
  });

  it('validates guest orders without Customer references and keeps historical links valid', async () => {
    const common = {
      orderNumber: 'RM20260101ABCDEF012345',
      checkoutSession: new mongoose.Types.ObjectId(),
      orderAccessTokenHash: 'hash',
      orderAccessTokenExpiresAt: new Date(Date.now() + 60_000),
      deliveryAddress: {
        houseNameOrAddress: '12 Market Road',
        locality: 'Fort Kochi',
        city: 'Kochi',
        district: 'Ernakulam',
        state: 'Kerala',
        pinCode: '682001',
        countryCode: 'IN',
      },
      items: [{
        product: new mongoose.Types.ObjectId(),
        productName: 'Sample dress',
        sku: 'SAMPLE-1',
        quantity: 1,
        unitPrice: 100,
      }],
      subtotal: 100,
      shippingCharge: 0,
      payableAmount: 100,
      reservationExpiresAt: new Date(Date.now() + 60_000),
    };
    const guestOrder = new Order({
      ...common,
      customerSnapshot: { name: 'Rose Guest', mobileNumber: '+919876543210' },
    });
    await guestOrder.validate();
    assert.equal(guestOrder.customer, undefined);
    assert.equal(guestOrder.customerSnapshot.verifiedMobile, undefined);

    const historicalOrder = new Order({
      ...common,
      customer: new mongoose.Types.ObjectId(),
      customerSnapshot: { name: 'Historical Customer', verifiedMobile: '+919876543210' },
    });
    await historicalOrder.validate();
    assert.ok(historicalOrder.customer);
  });
});
