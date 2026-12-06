import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Category from '../models/Category.js';
import adminRoutes from '../routes/adminRoutes.js';
import {
  ensureProductImageCapacity,
  uploadMultipleImages,
  uploadSingleImage,
} from '../middleware/imageUpload.js';

let server;
let baseUrl;

before(async () => {
  const app = express();
  app.post('/category-image', uploadSingleImage('image'), (request, response) =>
    response.status(201).json({ mime: request.file.detectedMimeType })
  );
  app.post('/product-main-image', uploadSingleImage('image'), (request, response) =>
    response.status(201).json({ mime: request.file.detectedMimeType })
  );
  app.post('/product-gallery', uploadMultipleImages('images'), ensureProductImageCapacity, (request, response) =>
    response.status(201).json({ count: request.files.length })
  );
  app.use('/api/admin', adminRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function uploadForm(files, field = 'image', fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  for (const file of files) form.append(field, new Blob([file.bytes], { type: file.type }), file.name || 'sample.png');
  return form;
}

async function post(path, form) {
  return fetch(`${baseUrl}${path}`, { method: 'POST', body: form });
}

describe('admin multipart image upload handling', () => {
  it('continues accepting URL-based product and category images in the existing fields', async () => {
    const product = new Product({
      sku: 'URL-IMAGE-1',
      slug: 'url-image-product',
      name: 'URL Image Product',
      description: 'URL image test',
      price: 100,
      category: new mongoose.Types.ObjectId(),
      stock: 1,
      images: [{ url: 'https://images.example.test/product.png', altText: 'Product' }],
    });
    await product.validate();
    assert.equal(product.images[0].url, 'https://images.example.test/product.png');

    const category = new Category({
      name: 'URL image category',
      slug: 'url-image-category',
      image: 'https://images.example.test/category.webp',
    });
    await category.validate();
    assert.equal(category.image, 'https://images.example.test/category.webp');
  });

  it('accepts category image, product main image, and multiple gallery image uploads', async () => {
    const category = await post('/category-image', uploadForm([{ bytes: png, type: 'image/png' }]));
    assert.equal(category.status, 201);
    assert.equal((await category.json()).mime, 'image/png');

    const main = await post('/product-main-image', uploadForm([{ bytes: png, type: 'image/png' }]));
    assert.equal(main.status, 201);
    assert.equal((await main.json()).mime, 'image/png');

    const gallery = await post('/product-gallery', uploadForm(
      [{ bytes: png, type: 'image/png' }, { bytes: png, type: 'image/png' }],
      'images'
    ));
    assert.equal(gallery.status, 201);
    assert.equal((await gallery.json()).count, 2);
  });

  it('rejects invalid MIME types and file content that does not match the declared type', async () => {
    const unsupported = await post('/category-image', uploadForm([{ bytes: png, type: 'text/plain' }]));
    assert.equal(unsupported.status, 400);
    assert.equal((await unsupported.json()).error.code, 'INVALID_IMAGE_TYPE');

    const spoofed = await post('/product-main-image', uploadForm([
      { bytes: Buffer.from('not actually an image'), type: 'image/png' },
    ]));
    assert.equal(spoofed.status, 400);
    assert.equal((await spoofed.json()).error.code, 'INVALID_IMAGE_CONTENT');
  });

  it('rejects files larger than 5 MB and gallery batches over 20 images', async () => {
    const oversized = await post('/category-image', uploadForm([
      { bytes: Buffer.alloc(5 * 1024 * 1024 + 1, 1), type: 'image/png' },
    ]));
    assert.equal(oversized.status, 400);
    assert.equal((await oversized.json()).error.code, 'IMAGE_TOO_LARGE');

    const tooMany = await post('/product-gallery', uploadForm(
      Array.from({ length: 21 }, () => ({ bytes: png, type: 'image/png' })),
      'images'
    ));
    assert.equal(tooMany.status, 400);
    assert.equal((await tooMany.json()).error.code, 'TOO_MANY_IMAGES');

    const capacityExceeded = await post('/product-gallery', uploadForm(
      [{ bytes: png, type: 'image/png' }],
      'images',
      { currentImageCount: '20' }
    ));
    assert.equal(capacityExceeded.status, 400);
    assert.equal((await capacityExceeded.json()).error.code, 'PRODUCT_IMAGE_LIMIT');
  });

  it('requires admin authentication before upload routes are reached', async () => {
    const response = await post('/api/admin/uploads/products/main-image', uploadForm([
      { bytes: png, type: 'image/png' },
    ]));
    assert.equal(response.status, 401);
  });
});
