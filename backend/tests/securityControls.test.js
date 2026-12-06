import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, describe, it } from 'node:test';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.js';
import {
  paymentCreationRateLimit,
  paymentVerificationRateLimit,
} from '../middleware/rateLimit.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';
import { processRazorpayWebhook } from '../services/paymentService.js';

const priorClientOrigin = process.env.CLIENT_ORIGIN;
const priorWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
const originalWebhookFindOne = PaymentWebhookEvent.findOne;
after(() => {
  if (priorClientOrigin === undefined) delete process.env.CLIENT_ORIGIN;
  else process.env.CLIENT_ORIGIN = priorClientOrigin;
  if (priorWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
  else process.env.RAZORPAY_WEBHOOK_SECRET = priorWebhookSecret;
  PaymentWebhookEvent.findOne = originalWebhookFindOne;
});

function fakeResponse() {
  return {
    headers: {},
    statusCode: 200,
    set(name, value) { this.headers[name] = value; return this; },
    status(value) { this.statusCode = value; return this; },
    json(value) { this.payload = value; return this; },
  };
}

describe('guest checkout and payment security controls', () => {
  it('allows only the configured browser origin on state-changing checkout routes', () => {
    process.env.CLIENT_ORIGIN = 'https://shop.example.test';
    let nextCalls = 0;
    const allowed = fakeResponse();
    requireTrustedOrigin(
      { headers: { origin: 'https://shop.example.test' } },
      allowed,
      () => { nextCalls += 1; }
    );
    assert.equal(nextCalls, 1);

    for (const origin of ['https://attacker.example', 'null', undefined]) {
      const response = fakeResponse();
      requireTrustedOrigin({ headers: { origin } }, response, () => { nextCalls += 1; });
      assert.equal(response.statusCode, 403);
      assert.equal(response.payload.error.code, 'UNTRUSTED_ORIGIN');
    }
    assert.equal(nextCalls, 1);
  });

  it('rate-limits payment creation and verification separately by client IP', () => {
    const ip = `security-test-${Math.random()}`;
    let createPasses = 0;
    let verifyPasses = 0;
    for (let index = 0; index < 10; index++)
      paymentCreationRateLimit({ ip }, fakeResponse(), () => { createPasses += 1; });
    const createBlocked = fakeResponse();
    paymentCreationRateLimit({ ip }, createBlocked, () => { createPasses += 1; });
    assert.equal(createPasses, 10);
    assert.equal(createBlocked.statusCode, 429);
    assert.equal(createBlocked.headers['Retry-After'] !== undefined, true);

    for (let index = 0; index < 30; index++)
      paymentVerificationRateLimit({ ip }, fakeResponse(), () => { verifyPasses += 1; });
    const verifyBlocked = fakeResponse();
    paymentVerificationRateLimit({ ip }, verifyBlocked, () => { verifyPasses += 1; });
    assert.equal(verifyPasses, 30);
    assert.equal(verifyBlocked.statusCode, 429);
  });

  it('skips business processing for an already processed Razorpay event ID', async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'unit-test-webhook-secret';
    let laterEventLookup = false;
    PaymentWebhookEvent.findOne = async () => {
      if (laterEventLookup) throw new Error('A processed duplicate must short-circuit.');
      laterEventLookup = true;
      return { status: 'processed' };
    };
    const rawBody = Buffer.from(JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_test', order_id: 'order_test' } } },
    }));
    const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');
    const result = await processRazorpayWebhook({
      rawBody,
      signature,
      eventId: 'evt_security_test',
    });
    assert.equal(result.duplicate, true);
    assert.equal(laterEventLookup, true);
  });
});
