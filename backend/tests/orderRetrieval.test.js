import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import Order from '../models/Order.js';
import { getAuthorizedOrder, OrderError } from '../services/orderService.js';

const orderNumber = 'RM20261201ABCDEF012345';
const validToken = 'a'.repeat(43);
const originalFindOne = Order.findOne;
afterEach(() => {
  Order.findOne = originalFindOne;
});

function fakeOrder() {
  const now = new Date();
  return {
    _id: { toString: () => 'order-id' },
    orderNumber,
    customerSnapshot: { name: 'Guest', mobileNumber: '+919876543210' },
    deliveryAddress: {
      houseNameOrAddress: '10 Market Road',
      locality: 'Market',
      city: 'Kochi',
      district: 'Ernakulam',
      state: 'Kerala',
      pinCode: '682001',
      countryCode: 'IN',
    },
    items: [
      {
        product: { toString: () => 'product-id' },
        productName: 'Cotton Dress',
        sku: 'RM-DRESS',
        image: 'https://example.test/dress.jpg',
        selectedSize: 'M',
        selectedColour: 'Red',
        quantity: 2,
        unitPrice: 500,
      },
    ],
    subtotal: 1000,
    discountAmount: 0,
    shippingCharge: 50,
    taxAmount: 0,
    payableAmount: 1050,
    currency: 'INR',
    paymentStatus: 'paid',
    status: 'confirmed',
    reservationExpiresAt: new Date(now.getTime() + 60_000),
    orderAccessTokenExpiresAt: new Date(now.getTime() + 60_000),
    createdAt: now,
    updatedAt: now,
  };
}

function mockFindOne(resultForFilter) {
  const filters = [];
  Order.findOne = (filter) => {
    filters.push(filter);
    return { select: () => Promise.resolve(resultForFilter(filter)) };
  };
  return filters;
}

describe('authorized order retrieval', () => {
  it('returns only the order matching its access-token hash', async () => {
    const order = fakeOrder();
    const filters = mockFindOne((filter) =>
      filter.orderAccessTokenHash === createHash('sha256').update(validToken).digest('hex')
        ? order
        : null
    );
    const result = await getAuthorizedOrder(orderNumber, validToken);
    assert.equal(filters.length, 1);
    assert.equal(filters[0].orderNumber, orderNumber);
    assert.equal(result.orderNumber, orderNumber);
    assert.equal(result.customer.name, 'Guest');
    assert.equal(result.items[0].quantity, 2);
    assert.equal(result.paymentOutcome, 'confirmed');
  });

  it('rejects a validly shaped token that is not authorized for the requested order', async () => {
    mockFindOne(() => null);
    await assert.rejects(
      getAuthorizedOrder(orderNumber, 'b'.repeat(43)),
      (error) => error instanceof OrderError && error.code === 'ORDER_NOT_FOUND'
    );
  });

  it('rejects invalid and expired recovery credentials', async () => {
    let queryCount = 0;
    let lastFilter;
    mockFindOne((filter) => {
      queryCount += 1;
      lastFilter = filter;
      const persistedExpiry = new Date(Date.now() - 60_000);
      if (filter.orderAccessTokenExpiresAt.$gt <= persistedExpiry) return fakeOrder();
      return null;
    });
    await assert.rejects(
      getAuthorizedOrder(orderNumber, 'bad-token'),
      (error) => error instanceof OrderError && error.code === 'ORDER_AUTHORIZATION_REQUIRED'
    );
    assert.equal(queryCount, 0);
    await assert.rejects(
      getAuthorizedOrder(orderNumber, validToken),
      (error) => error instanceof OrderError && error.code === 'ORDER_NOT_FOUND'
    );
    assert.equal(queryCount, 1);
    assert.ok(lastFilter.orderAccessTokenExpiresAt.$gt instanceof Date);
  });
});
