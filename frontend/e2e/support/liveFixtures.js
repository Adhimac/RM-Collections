import { randomBytes } from 'node:crypto';
import process from 'node:process';
import { expect, test as base, request } from '@playwright/test';

export const apiBaseUrl = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4400/api';
export const mongoConfigured = Boolean(process.env.E2E_MONGO_URI);
export const adminConfigured = Boolean(process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD);
export const liveConfigured = mongoConfigured && adminConfigured;
export const liveSkipReason = 'Live backend journey skipped: configure E2E_MONGO_URI, E2E_ADMIN_EMAIL, and E2E_ADMIN_PASSWORD as documented in E2E_TESTING.md.';

async function apiJson(api, method, path, data, token) {
  const apiPath = path.replace(/^\/+/, '');
  const response = await api[method](apiPath, {
    ...(data ? { data } : {}),
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
  if (!response.ok()) throw new Error(`Test fixture setup failed with HTTP ${response.status()}.`);
  return response.json();
}

async function createLiveFixture() {
  const api = await request.newContext({
    baseURL: `${apiBaseUrl.replace(/\/+$/, '')}/`,
    extraHTTPHeaders: { Origin: process.env.E2E_BASE_URL || 'http://127.0.0.1:5174' },
  });
  try {
    const login = await apiJson(api, 'post', '/admin/login', {
      email: process.env.E2E_ADMIN_EMAIL,
      password: process.env.E2E_ADMIN_PASSWORD,
    });
    const token = login.token;
    if (!token) throw new Error('Test admin authentication did not return a session.');

    const suffix = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
    const categoryName = `E2E Collection ${suffix}`;
    const categorySlug = `e2e-collection-${suffix}`;
    const categoryResponse = await apiJson(api, 'post', '/admin/categories', {
      name: categoryName,
      slug: categorySlug,
      description: 'Automated browser test data.',
      displayOrder: 999999,
    }, token);
    const category = categoryResponse.category;
    const productName = `E2E Variant Product ${suffix}`;
    const productResponse = await apiJson(api, 'post', '/admin/products', {
      sku: `E2E-${suffix}`.toUpperCase(),
      slug: `e2e-product-${suffix}`,
      name: productName,
      description: 'Automated browser test product.',
      price: 1250,
      category: category.id,
      sizes: ['M', 'L'],
      colours: [{ name: 'Blue' }],
      variants: [
        { sku: `E2E-${suffix}-M-BLUE`.toUpperCase(), size: 'M', colour: 'Blue', stock: 10000 },
        { sku: `E2E-${suffix}-L-BLUE`.toUpperCase(), size: 'L', colour: 'Blue', stock: 10000 },
      ],
      status: 'active',
    }, token);
    const product = productResponse.product;
    const couponCode = `E2E${suffix}`.toUpperCase();
    const couponResponse = await apiJson(api, 'post', '/admin/coupons', {
      code: couponCode,
      description: 'Automated browser test coupon.',
      discountType: 'percentage',
      discountValue: 10,
      applicableTo: 'entire_store',
      applicableProducts: [],
      minimumOrderValue: 0,
      maximumDiscountAmount: 250,
      startAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      totalUsageLimit: 100,
      isActive: true,
    }, token);
    const selectedCouponCode = `E2ESEL${suffix}`.toUpperCase();
    const selectedCouponResponse = await apiJson(api, 'post', '/admin/coupons', {
      code: selectedCouponCode,
      description: 'Automated selected product browser test coupon.',
      discountType: 'fixed',
      discountValue: 50,
      applicableTo: 'selected_products',
      applicableProducts: [product.id],
      minimumOrderValue: 0,
      startAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      totalUsageLimit: 100,
      isActive: true,
    }, token);

    return {
      api,
      token,
      category,
      product,
      coupon: couponResponse.coupon,
      couponCode,
      selectedCoupon: selectedCouponResponse.coupon,
      selectedCouponCode,
      suffix,
    };
  } catch (error) {
    await api.dispose();
    throw error;
  }
}

export const liveTest = base.extend({
  e2eData: [async ({ browserName }, use) => {
    void browserName;
    if (!liveConfigured) {
      await use(null);
      return;
    }
    const data = await createLiveFixture();
    try {
      // Playwright's fixture callback is named `use`; this is not a React hook.
      // eslint-disable-next-line react-hooks/rules-of-hooks
      await use(data);
    } finally {
      await data.api.dispose();
    }
  }, { scope: 'worker' }],
});

export async function loginThroughAdminUi(page) {
  await page.goto('/admin/login');
  await page.getByLabel('Email address').fill(process.env.E2E_ADMIN_EMAIL);
  await page.getByLabel('Password').fill(process.env.E2E_ADMIN_PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin(?:\/dashboard)?$/);
}

export async function navigateAdmin(page, section) {
  await page.getByRole('navigation', { name: 'Admin navigation' })
    .getByRole('link', { name: section, exact: true }).click();
}

export async function addFixtureProductToCart(page, product) {
  await page.goto(`/product/${product.id}`);
  await expect(page.getByRole('heading', { name: product.name })).toBeVisible();
  await page.getByRole('button', { name: 'M', exact: true }).click();
  await page.getByRole('button', { name: 'Blue', exact: true }).click();
  await page.getByRole('button', { name: /add to bag/i }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added to your bag.' })).toBeVisible();
}

export { expect };
