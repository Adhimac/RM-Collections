import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import Product from '../models/Product.js';
import {
  createPendingOrder,
  OrderError,
  getTotals,
  getPaymentOutcome,
  parseMoneyEnvironment,
  validateIndiaAddress,
  validateItems,
} from '../services/orderService.js';
import {
  assertPaymentProviderConfigured,
  canTransitionAdminOrderStatus,
  createRazorpayOrderWithGateway,
  fetchAndValidateRazorpayPayment,
  PaymentError,
  verifyHmac,
  verifyWebhookSignature,
} from '../services/paymentService.js';
import {
  getPaymentStatusPresentation,
  shouldClearCartForOrder,
} from '../../frontend/src/services/paymentStatus.js';

const originalEnvironment = new Map();
function withEnv(name, value) {
  if (!originalEnvironment.has(name)) originalEnvironment.set(name, process.env[name]);
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
after(() => {
  for (const [name, value] of originalEnvironment) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe('order input and totals', () => {
  it('normalizes valid product and variant input without accepting client prices', () => {
    const productId = new mongoose.Types.ObjectId().toString();
    assert.deepEqual(validateItems([{ productId, quantity: 2, variantSku: 'rm-red-s' }]), [
      { productId, quantity: 2, variantSku: 'RM-RED-S', size: '', colour: '' },
    ]);
    assert.throws(() => validateItems([{ productId, quantity: 1, price: 1 }]), OrderError);
  });

  it('rejects invalid ids, zero, negative, fractional and excessive quantities', () => {
    for (const quantity of [0, -1, 1.5, 1001])
      assert.throws(
        () => validateItems([{ productId: new mongoose.Types.ObjectId().toString(), quantity }]),
        OrderError
      );
    assert.throws(() => validateItems([{ productId: 'not-an-id', quantity: 1 }]), OrderError);
  });

  it('rejects checkout without verified authorization and rejects client totals', async () => {
    await assert.rejects(
      createPendingOrder({ items: [] }),
      (error) => error instanceof OrderError && error.statusCode === 401
    );
    await assert.rejects(
      createPendingOrder({ checkoutAuthorization: 'not-a-valid-token', items: [] }),
      (error) => error instanceof OrderError && error.statusCode === 401
    );
    await assert.rejects(
      createPendingOrder({ checkoutAuthorization: 'x'.repeat(43), items: [], total: 1 }),
      (error) => error instanceof OrderError && error.code === 'INVALID_REQUEST'
    );
  });

  it('requires confirmed shipping configuration and calculates paise without floating point drift', () => {
    withEnv('SHIPPING_CHARGE_INR', undefined);
    assert.throws(
      () => getTotals(10000),
      (error) => error instanceof OrderError && error.code === 'CHECKOUT_CONFIGURATION_ERROR'
    );
    withEnv('SHIPPING_CHARGE_INR', '25.50');
    withEnv('CHECKOUT_TAX_RATE_BPS', '500');
    assert.deepEqual(getTotals(10000), {
      subtotal: 100,
      discountAmount: 0,
      shippingCharge: 25.5,
      taxAmount: 5,
      payableAmount: 130.5,
    });
    withEnv('SHIPPING_CHARGE_INR', '-5');
    assert.throws(
      () => parseMoneyEnvironment('SHIPPING_CHARGE_INR', { required: true }),
      OrderError
    );
  });

  it('accepts Indian delivery state and six-digit PIN formats, rejecting outside-India data', () => {
    const address = {
      houseNameOrAddress: '12 Store Road',
      locality: 'Market',
      city: 'Kochi',
      district: 'Ernakulam',
      state: 'Kerala',
      pinCode: '682001',
    };
    assert.doesNotThrow(() => validateIndiaAddress(address));
    assert.doesNotThrow(() => validateIndiaAddress({ ...address, state: 'DL', pinCode: '110001' }));
    assert.throws(
      () => validateIndiaAddress({ ...address, state: 'California', pinCode: '902101' }),
      OrderError
    );
    assert.throws(() => validateIndiaAddress({ ...address, pinCode: '12345' }), OrderError);
  });
});

describe('payment security checks', () => {
  it('classifies captured, late captured, pending, failed, cancelled, and expired orders', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const base = { reservationExpiresAt: new Date('2026-01-01T12:15:00.000Z') };
    assert.equal(
      getPaymentOutcome({ ...base, status: 'confirmed', paymentStatus: 'paid' }, now),
      'confirmed'
    );
    assert.equal(
      getPaymentOutcome({ ...base, status: 'refund_pending', paymentStatus: 'paid' }, now),
      'refund_pending'
    );
    assert.equal(
      getPaymentOutcome({ ...base, status: 'pending_payment', paymentStatus: 'initiated' }, now),
      'pending'
    );
    assert.equal(
      getPaymentOutcome({ ...base, status: 'payment_failed', paymentStatus: 'failed' }, now),
      'failed'
    );
    assert.equal(
      getPaymentOutcome({ ...base, status: 'cancelled', paymentStatus: 'pending' }, now),
      'non_payable'
    );
    assert.equal(
      getPaymentOutcome({
        ...base,
        reservationExpiresAt: new Date('2026-01-01T11:59:00.000Z'),
        status: 'pending_payment',
        paymentStatus: 'pending',
      }, now),
      'non_payable'
    );
  });

  it('maps authoritative payment outcomes to clear checkout messages', () => {
    assert.match(
      getPaymentStatusPresentation({ paymentOutcome: 'refund_pending' }).message,
      /refund handling is required/i
    );
    assert.match(
      getPaymentStatusPresentation({ paymentOutcome: 'pending' }).message,
      /Check again/i
    );
    assert.match(
      getPaymentStatusPresentation({ paymentOutcome: 'confirmed' }).message,
      /order is confirmed/i
    );
    for (const paymentOutcome of ['pending', 'awaiting_payment', 'failed', 'non_payable']) {
      assert.ok(getPaymentStatusPresentation({ paymentOutcome }).title);
    }
  });

  it('clears the normal cart only for confirmed orders and preserves Buy Now carts', () => {
    assert.equal(shouldClearCartForOrder({ paymentOutcome: 'confirmed' }, false), true);
    for (const paymentOutcome of ['pending', 'awaiting_payment', 'failed', 'refund_pending', 'non_payable']) {
      assert.equal(shouldClearCartForOrder({ paymentOutcome }, false), false);
    }
    assert.equal(shouldClearCartForOrder({ paymentOutcome: 'confirmed' }, true), false);
  });

  it('verifies checkout signatures with constant-time HMAC comparison', () => {
    const secret = 'test-secret-only';
    const message = 'order_test|pay_test';
    const signature = createHmac('sha256', secret).update(message).digest('hex');
    assert.equal(verifyHmac(secret, message, signature), true);
    assert.equal(verifyHmac(secret, message, `${signature.slice(0, -1)}0`), false);
    assert.equal(verifyHmac(secret, `${message}!`, signature), false);
  });

  it('verifies webhook signatures against the exact raw body bytes', () => {
    const secret = 'webhook-test-secret';
    withEnv('RAZORPAY_WEBHOOK_SECRET', secret);
    const body = Buffer.from('{ "event":"payment.captured" }');
    const signature = createHmac('sha256', secret).update(body).digest('hex');
    assert.equal(verifyWebhookSignature(body, signature), true);
    assert.equal(
      verifyWebhookSignature(Buffer.from('{"event":"payment.captured"}'), signature),
      false
    );
    assert.equal(verifyWebhookSignature(body, 'invalid'), false);
    withEnv('RAZORPAY_WEBHOOK_SECRET', undefined);
    assert.throws(
      () => verifyWebhookSignature(body, signature),
      (error) => error instanceof PaymentError && error.code === 'WEBHOOK_NOT_CONFIGURED'
    );
  });

  it('fails closed when Razorpay API credentials are absent', () => {
    withEnv('RAZORPAY_KEY_ID', undefined);
    withEnv('RAZORPAY_KEY_SECRET', undefined);
    assert.throws(
      () => assertPaymentProviderConfigured(),
      (error) => error instanceof PaymentError && error.statusCode === 503
    );
  });

  it('keeps payment schema free of card or wallet credentials', () => {
    const payment = new Payment({ cardNumber: '4111111111111111', cvv: '123', upiPin: '1234' });
    assert.equal(payment.toObject().cardNumber, undefined);
    assert.equal(payment.toObject().cvv, undefined);
    assert.equal(payment.toObject().upiPin, undefined);
  });

  it('does not allow an unpaid order to enter fulfilment or confirmed state', () => {
    assert.equal(canTransitionAdminOrderStatus('pending_payment', 'pending', 'confirmed'), false);
    assert.equal(canTransitionAdminOrderStatus('pending_payment', 'failed', 'processing'), false);
    assert.equal(canTransitionAdminOrderStatus('confirmed', 'paid', 'processing'), true);
    assert.equal(canTransitionAdminOrderStatus('processing', 'paid', 'delivered'), false);
  });

  it('creates a mocked Razorpay order only from server-calculated INR totals', async () => {
    let capturedPayload;
    const gateway = {
      orders: {
        create: async (payload) => {
          capturedPayload = payload;
          return {
            id: 'order_mock_1',
            amount: payload.amount,
            currency: payload.currency,
            status: 'created',
          };
        },
      },
    };
    const result = await createRazorpayOrderWithGateway(gateway, {
      orderNumber: 'RM20260101ABCDEF012345',
      payableAmount: 123.45,
    });
    assert.equal(capturedPayload.amount, 12345);
    assert.equal(capturedPayload.currency, 'INR');
    assert.equal(capturedPayload.partial_payment, false);
    assert.equal(capturedPayload.receipt, 'RM20260101ABCDEF012345');
    assert.equal(result.id, 'order_mock_1');
    const invalidGateway = {
      orders: {
        create: async (payload) => ({ id: 'bad', amount: payload.amount + 1, currency: 'INR' }),
      },
    };
    await assert.rejects(
      createRazorpayOrderWithGateway(invalidGateway, {
        orderNumber: 'RM20260101ABCDEF012345',
        payableAmount: 123.45,
      }),
      (error) => error instanceof PaymentError
    );
  });

  it('validates mocked Razorpay payment fetch references, amount and INR currency', async () => {
    const gateway = {
      payments: {
        fetch: async () => ({
          id: 'pay_mock_1',
          order_id: 'order_mock_1',
          amount: 12345,
          currency: 'INR',
          status: 'captured',
        }),
      },
    };
    const payment = await fetchAndValidateRazorpayPayment(
      gateway,
      'pay_mock_1',
      'order_mock_1',
      12345
    );
    assert.equal(payment.status, 'captured');
    await assert.rejects(
      fetchAndValidateRazorpayPayment(gateway, 'pay_mock_1', 'order_other', 12345),
      (error) => error instanceof PaymentError && error.code === 'PAYMENT_REFERENCE_MISMATCH'
    );
  });
});

describe('order schema validation', () => {
  it('validates order snapshots and disallows payment amounts below one paise', async () => {
    const order = new Order({
      orderNumber: 'RM20260101ABCDEF012345',
      customer: new mongoose.Types.ObjectId(),
      checkoutSession: new mongoose.Types.ObjectId(),
      orderAccessTokenHash: 'hash',
      orderAccessTokenExpiresAt: new Date(Date.now() + 60_000),
      customerSnapshot: { name: 'Audit', verifiedMobile: '+919876543210' },
      deliveryAddress: {
        houseNameOrAddress: 'Test',
        locality: 'Test',
        city: 'Test',
        district: 'Test',
        state: 'Kerala',
        pinCode: '682001',
        countryCode: 'IN',
      },
      items: [
        {
          product: new mongoose.Types.ObjectId(),
          productName: 'Test item',
          sku: 'TEST-1',
          quantity: 1,
          unitPrice: 100,
        },
      ],
      subtotal: 100,
      shippingCharge: 0,
      payableAmount: 100,
      reservationExpiresAt: new Date(Date.now() + 60_000),
    });
    await assert.doesNotReject(order.validate());
    assert.equal(Payment.schema.path('amount').options.min, 1);
  });

  it('rejects reserved inventory above on-hand product stock', async () => {
    const product = new Product({
      sku: 'TEST-1',
      slug: 'test-item',
      name: 'Test item',
      description: 'Test',
      price: 100,
      category: new mongoose.Types.ObjectId(),
      stock: 1,
      reservedStock: 2,
    });
    await assert.rejects(product.validate(), (error) => Boolean(error.errors?.reservedStock));
  });
});
