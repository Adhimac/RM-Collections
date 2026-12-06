import { liveTest as test, expect, liveConfigured, liveSkipReason } from './support/liveFixtures.js';

test.describe('storefront integration with local test backend', () => {
  test.skip(!liveConfigured, liveSkipReason);

  test('searches and filters fixture products, opens details, selects a variant and persists a cart', async ({ page, e2eData }) => {
    await page.goto('/shop');
    await page.getByRole('searchbox', { name: 'Search products' }).fill(e2eData.product.name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: e2eData.product.name }).first().click();
    await expect(page.getByRole('heading', { name: e2eData.product.name })).toBeVisible();
    await page.getByRole('button', { name: 'M', exact: true }).click();
    await page.getByRole('button', { name: 'Blue', exact: true }).click();
    await page.getByRole('button', { name: /add to bag/i }).click();
    await page.goto('/cart');
    await page.getByRole('button', { name: `Increase ${e2eData.product.name} quantity` }).click();
    await expect(page.locator(`[aria-label="${e2eData.product.name} quantity"] output`)).toHaveText('2');
    await page.reload();
    await expect(page.locator(`[aria-label="${e2eData.product.name} quantity"] output`)).toHaveText('2');
    await page.getByRole('button', { name: /remove/i }).click();
    await expect(page.getByRole('heading', { name: 'Your shopping bag is empty' })).toBeVisible();
  });
});
