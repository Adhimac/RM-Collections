import process from 'node:process';

export const mockCategory = {
  id: 'e2e-category-1',
  name: 'Browser Test Collection',
  slug: 'browser-test-collection',
  status: 'active',
  displayOrder: 1,
};

export const mockProduct = {
  id: '64b000000000000000000001',
  sku: 'E2E-MOCK-001',
  slug: 'browser-test-dress',
  name: 'Browser Test Dress',
  description: 'A local browser test product.',
  price: 1250,
  category: mockCategory.name,
  categorySlug: mockCategory.slug,
  image: '',
  imageAlt: 'Browser Test Dress',
  galleryImages: [],
  sizes: ['M', 'L'],
  colors: [{ name: 'Blue' }],
  variants: [
    { sku: 'E2E-MOCK-M-BLUE', size: 'M', color: 'Blue', stock: 8 },
    { sku: 'E2E-MOCK-L-BLUE', size: 'L', color: 'Blue', stock: 4 },
  ],
  specifications: {},
  status: 'active',
  isFeatured: true,
  isBestseller: false,
};

export async function mockCatalog(page, apiBaseUrl = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4400/api') {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(new URL(apiBaseUrl).pathname.length) || '/';
    if (route.request().method() !== 'GET') return route.continue();

    if (path === '/categories') {
      return route.fulfill({ json: { success: true, categories: [mockCategory] } });
    }
    if (path === '/products') {
      const search = (url.searchParams.get('search') || '').toLowerCase();
      const category = url.searchParams.get('category');
      const matches = (!search || mockProduct.name.toLowerCase().includes(search)) &&
        (!category || category === mockCategory.slug);
      return route.fulfill({
        json: {
          success: true,
          items: matches ? [mockProduct] : [],
          pagination: { page: 1, limit: 12, total: matches ? 1 : 0, totalPages: matches ? 1 : 0, hasNextPage: false, hasPreviousPage: false },
        },
      });
    }
    if (path === `/products/${mockProduct.id}`) {
      return route.fulfill({ json: { success: true, product: mockProduct } });
    }
    return route.fallback();
  });
}

export async function expectNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  if (dimensions.content > dimensions.viewport) {
    throw new Error(`Horizontal overflow: content width ${dimensions.content}px exceeds viewport ${dimensions.viewport}px.`);
  }
}
