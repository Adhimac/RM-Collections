import { liveTest as test, expect, liveConfigured, liveSkipReason, loginThroughAdminUi, navigateAdmin } from './support/liveFixtures.js';
import process from 'node:process';

test.describe('admin management browser journeys', () => {
  test.skip(!liveConfigured, liveSkipReason);

  test('protects admin routes and opens the dashboard after dedicated test admin login', async ({ page }) => {
    await page.goto('/admin/coupons');
    await expect(page).toHaveURL(/\/admin\/login$/);
    await loginThroughAdminUi(page);
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible();
    await expect(page.getByRole('navigation', { name: /admin/i })).toBeVisible();
  });

  test('searches products and categories, and opens order and customer lists', async ({ page, e2eData }) => {
    await loginThroughAdminUi(page);

    await navigateAdmin(page, 'Products');
    await page.getByRole('textbox', { name: 'Search products' }).fill(e2eData.product.name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const productRow = page.locator('tr').filter({ hasText: e2eData.product.name });
    await expect(productRow).toBeVisible();
    await productRow.locator('button[title="Deactivate"]').click();
    await expect(productRow.locator('.admin-status')).toHaveText('inactive');
    await productRow.locator('button[title="Activate"]').click();
    await expect(productRow.locator('.admin-status')).toHaveText('active');

    await navigateAdmin(page, 'Categories');
    await page.getByRole('textbox', { name: 'Search categories' }).fill(e2eData.category.name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const categoryCard = page.locator('.admin-category-card').filter({ hasText: e2eData.category.name });
    await expect(categoryCard).toBeVisible();
    await categoryCard.getByRole('button', { name: 'Edit' }).click();
    const categoryDialog = page.getByRole('dialog');
    await categoryDialog.getByLabel(/description/i).fill('Edited by the browser test.');
    await categoryDialog.getByRole('button', { name: 'Save category' }).click();
    await expect(page.getByText('Category updated.')).toBeVisible();

    await navigateAdmin(page, 'Orders');
    await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
    await expect(page.locator('.admin-order-list, .admin-empty')).toBeVisible();

    await navigateAdmin(page, 'Customers');
    await expect(page.getByRole('heading', { name: 'Customers' })).toBeVisible();
    await expect(page.locator('.admin-customer-list, .admin-empty')).toBeVisible();
  });

  test('opens a real guest order detail without treating its mobile as a customer record', async ({ page, e2eData }) => {
    const authResponse = await e2eData.api.post('checkout/authorize', {
      data: {
        fullName: 'E2E Guest Order',
        mobileNumber: '9876543210',
        deliveryAddress: {
          address: '1 E2E Test Road', locality: 'Test Locality', city: 'Kochi',
          district: 'Ernakulam', state: 'Kerala', pinCode: '682001',
        },
      },
    });
    expect(authResponse.ok()).toBe(true);
    const authorization = (await authResponse.json()).checkoutAuthorization;
    const orderResponse = await e2eData.api.post('orders', {
      data: {
        checkoutAuthorization: authorization,
        items: [{ productId: e2eData.product.id, quantity: 1, variantSku: e2eData.product.variants[0].sku, size: 'M', colour: 'Blue' }],
      },
    });
    expect(orderResponse.ok()).toBe(true);
    const order = (await orderResponse.json()).order;

    await loginThroughAdminUi(page);
    await navigateAdmin(page, 'Orders');
    await page.getByRole('textbox', { name: 'Search orders by order number or customer' }).fill(order.orderNumber);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const orderCard = page.locator('.admin-order-card').filter({ hasText: order.orderNumber });
    await orderCard.getByRole('button', { name: /view order/i }).click();
    const details = page.getByRole('dialog');
    await expect(details.getByRole('heading', { name: order.orderNumber })).toBeVisible();
    await expect(details.getByRole('heading', { name: 'Delivery address' })).toBeVisible();
    await expect(details).toContainText('E2E Guest Order');
    await expect(details.getByRole('button', { name: /mark processing/i })).toHaveCount(0);
    await details.getByRole('button', { name: 'Close order details' }).click();

    await navigateAdmin(page, 'Customers');
    await page.getByRole('textbox', { name: 'Search customers by name, mobile number, or email' }).fill('9876543210');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No matching customers')).toBeVisible();
  });

  test('opens a dedicated verified customer detail when configured', async ({ page, e2eData }) => {
    test.skip(!process.env.E2E_CUSTOMER_ID, 'Set E2E_CUSTOMER_ID to a verified test customer already in the isolated E2E database.');
    const response = await e2eData.api.get(`admin/customers/${encodeURIComponent(process.env.E2E_CUSTOMER_ID)}`, {
      headers: { Authorization: `Bearer ${e2eData.token}` },
    });
    expect(response.ok()).toBe(true);
    const customer = (await response.json()).customer;
    await loginThroughAdminUi(page);
    await navigateAdmin(page, 'Customers');
    await page.getByRole('textbox', { name: 'Search customers by name, mobile number, or email' }).fill(customer.fullName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: 'View customer' }).click();
    await expect(page.getByRole('dialog')).toContainText(customer.fullName);
  });

  test('updates a dedicated paid order fulfilment status when configured', async ({ page, e2eData }) => {
    test.skip(!process.env.E2E_PAID_ORDER_ID, 'Set E2E_PAID_ORDER_ID to a paid test order already in the isolated E2E database. Status mutation is persistent.');
    const response = await e2eData.api.get(`admin/orders/${encodeURIComponent(process.env.E2E_PAID_ORDER_ID)}`, {
      headers: { Authorization: `Bearer ${e2eData.token}` },
    });
    expect(response.ok()).toBe(true);
    const order = (await response.json()).order;
    expect(order.paymentStatus).toBe('paid');
    expect(['confirmed', 'processing', 'shipped']).toContain(order.status);
    await loginThroughAdminUi(page);
    await navigateAdmin(page, 'Orders');
    await page.getByRole('textbox', { name: 'Search orders by order number or customer' }).fill(order.orderNumber);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.locator('.admin-order-card').filter({ hasText: order.orderNumber }).getByRole('button', { name: /view order/i }).click();
    const details = page.getByRole('dialog');
    const nextStatus = order.status === 'confirmed' ? 'processing' : order.status === 'processing' ? 'shipped' : 'delivered';
    await details.getByRole('button', { name: new RegExp(`mark ${nextStatus}`, 'i') }).click();
    await expect(page.getByText(new RegExp(`moved to ${nextStatus}`, 'i'))).toBeVisible();
    const persistedResponse = await e2eData.api.get(`admin/orders/${encodeURIComponent(order.id)}`, {
      headers: { Authorization: `Bearer ${e2eData.token}` },
    });
    expect(persistedResponse.ok()).toBe(true);
    expect((await persistedResponse.json()).order.status).toBe(nextStatus);
  });

  test('creates, edits, searches, filters and deactivates a selected-product coupon', async ({ page, e2eData }) => {
    await loginThroughAdminUi(page);
    await navigateAdmin(page, 'Coupons');
    await page.getByRole('button', { name: /create coupon/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/coupon code/i).fill(`UI${e2eData.suffix}`.toUpperCase());
    await dialog.getByLabel(/description/i).fill('Created by the Playwright admin journey.');
    await dialog.getByLabel(/discount type/i).selectOption('percentage');
    await dialog.getByLabel(/percentage off/i).fill('15');
    await dialog.getByLabel(/minimum order value/i).fill('0');
    await dialog.getByLabel(/applies to/i).selectOption('selected_products');
    const productSearch = dialog.getByRole('textbox', { name: 'Search products' });
    await productSearch.fill(e2eData.product.name);
    await dialog.getByRole('button', { name: 'Search', exact: true }).click();
    await dialog.getByLabel(new RegExp(e2eData.product.name)).check();
    const datetime = dialog.locator('input[type="datetime-local"]');
    const now = new Date();
    const localInputValue = (date) => {
      const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
      return local.toISOString().slice(0, 16);
    };
    await datetime.nth(0).fill(localInputValue(new Date(now.getTime() - 60_000)));
    await datetime.nth(1).fill(localInputValue(new Date(now.getTime() + 86_400_000)));
    page.once('dialog', (confirm) => confirm.accept());
    await dialog.getByRole('button', { name: 'Create coupon' }).click();
    const createdCode = `UI${e2eData.suffix}`.toUpperCase();
    await expect(page.getByText(createdCode, { exact: true })).toBeVisible();

    await page.getByRole('textbox', { name: 'Search coupons' }).fill(createdCode);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const row = page.locator('tr').filter({ hasText: createdCode });
    await expect(row).toContainText('1 products');
    await row.getByRole('button', { name: `Edit ${createdCode}` }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Edit coupon' })).toBeVisible();
    await page.getByRole('dialog').getByLabel(/description/i).fill('Updated by the Playwright admin journey.');
    page.once('dialog', (confirm) => confirm.accept());
    const updateResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/api/admin/coupons/') && response.request().method() === 'PATCH'
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    const updateResponse = await updateResponsePromise;
    if (!updateResponse.ok()) {
      const errorBody = await updateResponse.json();
      throw new Error(`Coupon edit API returned ${updateResponse.status()}: ${JSON.stringify(errorBody.error)}`);
    }
    await expect(page.getByText('Coupon changes saved.')).toBeVisible();

    const updatedRow = page.locator('tr').filter({ hasText: createdCode });
    page.once('dialog', (confirm) => confirm.accept());
    await updatedRow.getByRole('button', { name: 'Deactivate' }).click();
    await expect(updatedRow.getByText('Inactive')).toBeVisible();
    await page.getByLabel('Status').selectOption('active');
    await expect(page.locator('tr').filter({ hasText: createdCode })).toHaveCount(0);
  });
});
