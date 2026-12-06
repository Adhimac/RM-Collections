import { liveTest as test, expect, liveConfigured, liveSkipReason, addFixtureProductToCart } from './support/liveFixtures.js';

async function fillValidGuest(page) {
  await page.locator('[name="fullName"]').fill('E2E Test Guest');
  await page.locator('[name="mobileNumber"]').fill('9876543210');
  await page.locator('[name="address"]').fill('1 E2E Test Road');
  await page.locator('[name="locality"]').fill('Test Locality');
  await page.locator('[name="city"]').fill('Kochi');
  await page.locator('[name="district"]').fill('Ernakulam');
  await page.locator('[name="state"]').fill('Kerala');
  await page.locator('[name="pinCode"]').fill('682001');
}

test.describe('guest checkout integration with local test backend', () => {
  test.skip(!liveConfigured, liveSkipReason);

  test('validates a selected-product coupon and creates a server-priced guest order', async ({ page, e2eData }) => {
    await addFixtureProductToCart(page, e2eData.product);
    await page.goto('/checkout');
    await fillValidGuest(page);

    await page.locator('#checkout-coupon-code').fill('NOT-A-REAL-COUPON');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('alert')).toContainText('not found');

    await page.locator('#checkout-coupon-code').fill(e2eData.selectedCouponCode);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText(`Coupon discount ${e2eData.selectedCouponCode}`)).toBeVisible();
    await expect(page.getByText('Shipping charge')).toBeVisible();
    await expect(page.getByText('Final payable amount')).toBeVisible();

    await page.getByRole('button', { name: /remove coupon/i }).click();
    await expect(page.getByText('Coupon discount')).toHaveCount(0);
    await page.locator('#checkout-coupon-code').fill(e2eData.selectedCouponCode);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.guest-checkout-coupon-applied')).toBeVisible();

    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page).toHaveURL(/\/order-confirmation\//);
    await expect(page.getByText(`Coupon discount ${e2eData.selectedCouponCode}`)).toBeVisible();
    await expect(page.getByText('Final payable amount')).toBeVisible();
  });

  test('requires a fresh coupon preview after the cart quantity changes', async ({ page, e2eData }) => {
    await addFixtureProductToCart(page, e2eData.product);
    await page.goto('/checkout');
    await fillValidGuest(page);
    await page.locator('#checkout-coupon-code').fill(e2eData.selectedCouponCode);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.guest-checkout-coupon-applied')).toBeVisible();

    await page.getByRole('link', { name: /back to shopping bag/i }).click();
    await page.getByRole('button', { name: `Increase ${e2eData.product.name} quantity` }).click();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Delivery details' })).toBeVisible();
    await expect(page.locator('.guest-checkout-coupon-applied')).toHaveCount(0);
    await expect(page.locator('.guest-checkout-summary-lines')).toContainText('2,500');
  });

  test('recovers an order after the server commits but its first response is lost', async ({ page, e2eData }) => {
    await addFixtureProductToCart(page, e2eData.product);
    await page.goto('/checkout');
    await fillValidGuest(page);

    let firstOrderNumber;
    let orderCalls = 0;
    await page.route('**/api/orders', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      orderCalls += 1;
      const response = await route.fetch();
      const payload = await response.json();
      if (orderCalls === 1) {
        firstOrderNumber = payload.order?.orderNumber;
        await route.abort();
      } else {
        expect(payload.order?.orderNumber).toBe(firstOrderNumber);
        await route.fulfill({ response, body: JSON.stringify(payload) });
      }
    });

    await page.getByRole('button', { name: /continue to order confirmation/i }).click();
    await expect(page.getByRole('button', { name: /recover existing order/i })).toBeVisible();
    await page.getByRole('button', { name: /recover existing order/i }).click();
    await expect(page).toHaveURL(new RegExp(`/order-confirmation/${firstOrderNumber}$`));
    expect(orderCalls).toBe(2);
  });
});
