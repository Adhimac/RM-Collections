import { liveTest as test, expect, liveConfigured, liveSkipReason, addFixtureProductToCart } from './support/liveFixtures.js';
import process from 'node:process';

const razorpayTestKeyConfigured = Boolean(
  process.env.E2E_RAZORPAY_KEY_ID?.startsWith('rzp_test_') &&
  process.env.E2E_RAZORPAY_KEY_SECRET
);

test.describe('Razorpay Test Mode browser setup', () => {
  test.skip(!liveConfigured, liveSkipReason);
  test.skip(!razorpayTestKeyConfigured, 'Payment creation requires E2E_RAZORPAY_KEY_ID beginning with rzp_test_ and its test-mode secret.');

  test('creates a Test Mode payment order and reuses it on a duplicate payment retry', async ({ page, e2eData }) => {
    await addFixtureProductToCart(page, e2eData.product);
    await page.goto('/checkout');
    await page.locator('[name="fullName"]').fill('E2E Payment Guest');
    await page.locator('[name="mobileNumber"]').fill('9876543210');
    await page.locator('[name="address"]').fill('1 E2E Test Road');
    await page.locator('[name="locality"]').fill('Test Locality');
    await page.locator('[name="city"]').fill('Kochi');
    await page.locator('[name="district"]').fill('Ernakulam');
    await page.locator('[name="state"]').fill('Kerala');
    await page.locator('[name="pinCode"]').fill('682001');
    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page).toHaveURL(/\/order-confirmation\//);

    const paymentOrders = [];
    const paymentResults = [];
    page.on('response', async (response) => {
      if (response.url().endsWith('/payments/create') && response.request().method() === 'POST') {
        const payload = await response.json().catch(() => ({}));
        if (response.ok()) {
          paymentOrders.push({
            providerOrderId: payload.payment?.providerOrderId,
            testKey: /^rzp_test_/.test(payload.payment?.keyId || ''),
          });
        }
        paymentResults.push({
          status: response.status(),
          errorCode: payload.error?.code,
          errorMessage: payload.error?.message,
        });
      }
    });
    await page.route('https://checkout.razorpay.com/v1/checkout.js', (route) => route.abort());
    await page.getByRole('button', { name: /pay securely with razorpay/i }).click();
    await expect(page.getByRole('alert')).toContainText(/load razorpay checkout/i);
    await expect.poll(() => paymentResults.length).toBe(1);
    expect(paymentResults[0].status, JSON.stringify(paymentResults[0])).toBe(201);
    expect(paymentOrders).toHaveLength(1);
    expect(paymentOrders[0].testKey).toBe(true);
    await page.getByRole('button', { name: /pay securely with razorpay/i }).click();
    await expect(page.getByRole('alert')).toContainText(/load razorpay checkout/i);
    await expect.poll(() => paymentResults.length).toBe(2);
    expect(paymentResults[1].status, JSON.stringify(paymentResults[1])).toBe(201);
    expect(paymentOrders).toHaveLength(2);
    expect(paymentOrders[1].providerOrderId).toBe(paymentOrders[0].providerOrderId);
    expect(paymentOrders[1].testKey).toBe(true);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['rose-cart']);
  });
});
