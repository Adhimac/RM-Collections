import { expect, test } from '@playwright/test';
import process from 'node:process';
import { mockCatalog, mockProduct } from './support/mockCatalog.js';

const apiBase = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4400/api';
const orderNumber = 'E2E-MOCK-ORDER-001';
const order = {
  orderNumber,
  items: [{ productId: mockProduct.id, name: mockProduct.name, quantity: 1, unitPrice: 1250, size: 'M', colour: 'Blue' }],
  subtotal: 1250,
  discountAmount: 125,
  shippingCharge: 100,
  taxAmount: 0,
  payableAmount: 1225,
  currency: 'INR',
  coupon: { code: 'BROWSER10' },
  customer: { name: 'Browser Guest', mobileNumber: '+919876543210' },
  deliveryAddress: {
    houseNameOrAddress: '1 Browser Test Road',
    locality: 'Test Locality',
    city: 'Kochi',
    district: 'Ernakulam',
    state: 'Kerala',
    pinCode: '682001',
    countryCode: 'IN',
  },
  status: 'pending',
  paymentStatus: 'pending',
  paymentOutcome: 'pending',
  reservationExpiresAt: new Date(Date.now() + 900000).toISOString(),
};

async function addCart(page) {
  await page.addInitScript((product) => {
    localStorage.setItem('rose-cart', JSON.stringify([{
      id: product.id,
      name: product.name,
      price: product.price,
      image: '',
      size: 'M',
      color: 'Blue',
      quantity: 1,
      variants: product.variants,
    }]));
  }, mockProduct);
}

async function fillGuestDetails(page, { mobile = '9876543210', pinCode = '682001' } = {}) {
  await page.locator('[name="fullName"]').fill('Browser Test Guest');
  await page.locator('[name="mobileNumber"]').fill(mobile);
  await page.locator('[name="address"]').fill('1 Browser Test Road');
  await page.locator('[name="locality"]').fill('Test Locality');
  await page.locator('[name="city"]').fill('Kochi');
  await page.locator('[name="district"]').fill('Ernakulam');
  await page.locator('[name="state"]').fill('Kerala');
  await page.locator('[name="pinCode"]').fill(pinCode);
}

async function mockCheckoutApi(page, { failFirstOrder = false } = {}) {
  await mockCatalog(page, apiBase);
  let orderRequests = 0;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(new URL(apiBase).pathname.length) || '/';
    if (request.method() === 'POST' && path === '/checkout/authorize') {
      return route.fulfill({ status: 201, json: { success: true, checkoutAuthorization: 'a'.repeat(43) } });
    }
    if (request.method() === 'POST' && path === '/checkout/coupons/validate') {
      const body = request.postDataJSON();
      if (body.code !== 'BROWSER10') {
        return route.fulfill({ status: 404, json: { success: false, valid: false, error: { code: 'COUPON_NOT_FOUND', message: 'This coupon code was not found.' } } });
      }
      return route.fulfill({ status: 200, json: {
        success: true,
        valid: true,
        couponCode: 'BROWSER10',
        subtotal: 1250,
        discountAmount: 125,
        shippingCharge: 100,
        taxAmount: 0,
        payableAmount: 1225,
        currency: 'INR',
        message: 'Coupon applied to this cart.',
      } });
    }
    if (request.method() === 'POST' && path === '/orders') {
      orderRequests += 1;
      if (failFirstOrder && orderRequests === 1) {
        return route.fulfill({ status: 503, json: { success: false, error: { code: 'TEMPORARY_ERROR', message: 'Order response was interrupted.' } } });
      }
      const body = request.postDataJSON();
      expect(body.couponCode).toBe('BROWSER10');
      expect(body.items[0]).toMatchObject({ productId: mockProduct.id, quantity: 1, size: 'M', colour: 'Blue' });
      return route.fulfill({ status: 201, json: { success: true, order } });
    }
    if (request.method() === 'GET' && path === `/orders/${orderNumber}`) {
      return route.fulfill({ status: 200, json: { success: true, order } });
    }
    return route.fallback();
  });
  return { getOrderRequestCount: () => orderRequests };
}

test.describe('guest checkout browser flow with isolated API responses', () => {
  test('validates required guest details, mobile number and PIN without account creation', async ({ page }) => {
    await mockCheckoutApi(page);
    await addCart(page);
    await page.goto('/checkout');
    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page.locator('[name="fullName"]')).toHaveAttribute('aria-invalid', 'true');
    await fillGuestDetails(page, { mobile: '12345', pinCode: '123' });
    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page.getByText('Enter a valid 10-digit Indian mobile number.')).toBeVisible();
    await expect(page.getByText('Enter a valid six-digit PIN code.')).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['rose-cart']);
  });

  test('previews, rejects and removes coupons, creates an order, and safely retries the same request', async ({ page }) => {
    const api = await mockCheckoutApi(page, { failFirstOrder: true });
    await addCart(page);
    await page.goto('/checkout');
    await fillGuestDetails(page);

    await page.locator('#checkout-coupon-code').fill('INVALID');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'This coupon code was not found.' })).toBeVisible();

    await page.locator('#checkout-coupon-code').fill('browser10');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText('Coupon discount')).toBeVisible();
    await expect(page.getByText('₹1,225.00')).toBeVisible();
    await page.getByRole('button', { name: /remove coupon/i }).click();
    await expect(page.getByText('Coupon discount')).toHaveCount(0);
    await page.locator('#checkout-coupon-code').fill('BROWSER10');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.guest-checkout-coupon-applied')).toBeVisible();

    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Order response was interrupted.' })).toBeVisible();
    await page.getByRole('button', { name: /recover existing order/i }).click();
    await expect(page).toHaveURL(new RegExp(`/order-confirmation/${orderNumber}$`));
    await expect(page.getByText('Coupon discount')).toBeVisible();
    expect(api.getOrderRequestCount()).toBe(2);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['rose-cart']);
  });
});
