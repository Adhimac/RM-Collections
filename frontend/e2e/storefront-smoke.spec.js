import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow, mockCatalog, mockCategory, mockProduct } from './support/mockCatalog.js';

test.describe('storefront browser smoke journeys', () => {
  test.beforeEach(async ({ page }) => {
    await mockCatalog(page);
  });

  test('homepage and primary navigation load, and category links open the collection', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('header.navbar')).toBeVisible();
    const shopLink = page.locator('header.navbar').getByRole('link', { name: 'Shop All', exact: true });
    await expect(shopLink).toBeVisible();
    await shopLink.click();
    await expect(page.getByRole('heading', { name: 'Pieces to feel good in' })).toBeVisible();
    await page.getByRole('link', { name: mockCategory.name }).first().click();
    await expect(page).toHaveURL(new RegExp(`/shop/${mockCategory.slug}$`));
    await expect(page.getByRole('heading', { name: mockCategory.name })).toBeVisible();
  });

  test('search, product detail, variants, cart quantity, removal and cart persistence work', async ({ page }) => {
    await page.goto('/shop');
    await page.getByRole('searchbox', { name: 'Search products' }).fill(mockProduct.name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: mockProduct.name }).first().click();
    await expect(page.getByRole('heading', { name: mockProduct.name })).toBeVisible();
    await page.getByRole('button', { name: 'M', exact: true }).click();
    await page.getByRole('button', { name: 'Blue', exact: true }).click();
    await page.getByRole('button', { name: /add to bag/i }).click();
    await page.goto('/cart');
    const quantity = page.locator(`[aria-label="${mockProduct.name} quantity"]`);
    await quantity.getByRole('button', { name: `Increase ${mockProduct.name} quantity` }).click();
    await expect(quantity.locator('output')).toHaveText('2');
    await page.reload();
    await expect(page.getByRole('heading', { name: mockProduct.name })).toBeVisible();
    await expect(page.locator(`[aria-label="${mockProduct.name} quantity"] output`)).toHaveText('2');
    await page.getByRole('button', { name: /remove/i }).click();
    await expect(page.getByRole('heading', { name: 'Your shopping bag is empty' })).toBeVisible();
  });

  for (const width of [375, 390, 1280]) {
    test(`has no horizontal overflow at ${width}px width`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await mockCatalog(page);
      await page.goto('/shop');
      await expect(page.getByRole('heading', { name: 'Pieces to feel good in' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      if (width < 600) {
        const menu = page.getByRole('button', { name: 'Open navigation menu' });
        await expect(menu).toBeVisible();
        await menu.click();
        await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
      }
    });
  }
});
