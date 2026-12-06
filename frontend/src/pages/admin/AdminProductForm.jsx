import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading, AdminSuccess } from '../../components/admin/AdminStates';

const emptyForm = {
  sku: '',
  slug: '',
  name: '',
  description: '',
  price: '',
  oldPrice: '',
  images: [],
  category: '',
  subcategory: '',
  sizesText: '',
  coloursText: '',
  stock: '0',
  variants: [],
  specificationsText: '',
  badge: '',
  status: 'active',
  isFeatured: false,
  isBestseller: false,
};
const csv = (value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export default function AdminProductForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { token, logout } = useAdminAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [hasVariants, setHasVariants] = useState(false);
  const [hasSavedOriginalPrice, setHasSavedOriginalPrice] = useState(false);
  const [slugEdited, setSlugEdited] = useState(editing);
  const [uploadProgress, setUploadProgress] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [categoryResult, productResult] = await Promise.all([
        adminApi.categories(token, { page: 1, limit: 100, status: 'all' }, logout),
        editing ? adminApi.product(token, id, logout) : Promise.resolve(null),
      ]);
      setCategories(categoryResult.items);
      if (productResult?.product) {
        const product = productResult.product;
        setForm({
          sku: product.sku || '',
          slug: product.slug || '',
          name: product.name || '',
          description: product.description || '',
          price: String(product.price ?? ''),
          oldPrice: product.oldPrice == null ? '' : String(product.oldPrice),
          images: (product.images || []).map((image) => ({ url: image.url, altText: image.altText || '' })),
          category: product.categoryId || product.category?.id || '',
          subcategory: product.subcategory || '',
          sizesText: (product.sizes || []).join(', '),
          coloursText: (product.colours || []).map((colour) => colour.name).join(', '),
          stock: String(product.stock ?? 0),
          variants: product.variants || [],
          specificationsText: (product.specifications || [])
            .map((item) => `${item.name}: ${item.value}`)
            .join('\n'),
          badge: product.badge || '',
          status: product.status || 'active',
          isFeatured: Boolean(product.isFeatured),
          isBestseller: Boolean(product.isBestseller),
        });
        setHasSavedOriginalPrice(product.oldPrice != null);
        setHasVariants(Boolean(product.variants?.length));
      }
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout, editing, id]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const activeCategories = useMemo(
    () =>
      categories.filter(
        (category) => category.status === 'active' || category.id === form.category
      ),
    [categories, form.category]
  );
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  function productPayload() {
    const images = form.images.map((image) => ({ url: image.url.trim(), altText: image.altText || form.name.trim() }));
    const colours = csv(form.coloursText).map((name) => ({ name }));
    const specifications = form.specificationsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf(':');
        if (separator < 1 || !line.slice(separator + 1).trim())
          throw new Error('Specifications must use one “Name: Value” entry per line.');
        return { name: line.slice(0, separator).trim(), value: line.slice(separator + 1).trim() };
      });
    const payload = {
      sku: form.sku.trim(),
      slug: form.slug.trim().toLowerCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      category: form.category,
      images,
      subcategory: form.subcategory.trim(),
      sizes: csv(form.sizesText),
      colours,
      specifications,
      badge: form.badge.trim(),
      status: form.status,
      isFeatured: form.isFeatured,
      isBestseller: form.isBestseller,
    };
    if (form.oldPrice !== '') payload.oldPrice = Number(form.oldPrice);
    payload.variants = hasVariants
      ? form.variants
          .filter((variant) => variant.sku.trim())
          .map((variant) => ({
            sku: variant.sku.trim(),
            ...(variant.size.trim() ? { size: variant.size.trim() } : {}),
            ...(variant.colour.trim() ? { colour: variant.colour.trim() } : {}),
            stock: Number(variant.stock),
          }))
      : [];
    if (!hasVariants) payload.stock = Number(form.stock);
    return payload;
  }

  function setImageUrls(value) {
    const urls = value.split('\n').map((url) => url.trim()).filter(Boolean);
    const retained = new Set(urls);
    form.images.filter((image) => !retained.has(image.url)).forEach((image) => cleanupImage(image.url));
    set('images', urls.map((url) => ({
      url,
      altText: form.images.find((image) => image.url === url)?.altText || form.name.trim(),
    })));
  }

  function cleanupImage(url) {
    if (url) adminApi.cleanupUploadedAsset(token, url, logout).catch(() => {});
  }

  async function uploadMainImage(file) {
    if (!file) return;
    setError(null);
    setUploadProgress(0);
    try {
      const result = await adminApi.uploadProductMainImage(token, file, setUploadProgress, logout);
      const image = { url: result.image.secure_url, altText: form.name.trim() };
      if (form.images[0]?.url && form.images[0].url !== image.url) cleanupImage(form.images[0].url);
      set('images', form.images.length ? [image, ...form.images.slice(1)] : [image]);
    } catch (uploadError) {
      setError(uploadError);
    } finally {
      setUploadProgress(null);
    }
  }

  async function uploadGalleryImages(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const remaining = 20 - form.images.length;
    if (files.length > remaining) {
      setError(new Error(`You can add ${remaining} more image${remaining === 1 ? '' : 's'} to this product.`));
      return;
    }
    setError(null);
    setUploadProgress(0);
    try {
      const result = await adminApi.uploadProductGalleryImages(token, files, id, form.images.length, setUploadProgress, logout);
      set('images', [...form.images, ...result.images.map((image) => ({
        url: image.secure_url,
        altText: form.name.trim(),
      }))]);
    } catch (uploadError) {
      setError(uploadError);
    } finally {
      setUploadProgress(null);
    }
  }

  function removeImage(index) {
    cleanupImage(form.images[index]?.url);
    set('images', form.images.filter((_, position) => position !== index));
  }

  function moveGalleryImage(index, direction) {
    const target = index + direction;
    if (index === 0 || target < 1 || target >= form.images.length) return;
    const images = [...form.images];
    [images[index], images[target]] = [images[target], images[index]];
    set('images', images);
  }

  async function submit(event) {
    event.preventDefault();
    setError(null);
    setSuccess('');
    let payload;
    try {
      payload = productPayload();
    } catch (parseError) {
      setError(parseError);
      return;
    }
    if (!payload.category) {
      setError(new Error('Select a category.'));
      return;
    }
    if (payload.oldPrice !== undefined && payload.oldPrice <= payload.price) {
      setError(new Error('Original price must be greater than the current price.'));
      return;
    }
    if (editing && hasSavedOriginalPrice && payload.oldPrice === undefined) {
      setError(
        new Error(
          'The current API cannot clear an existing original price. Enter a new value to update it.'
        )
      );
      return;
    }
    if (hasVariants && payload.variants.length === 0) {
      setError(new Error('Add at least one variant, or switch to product-level stock.'));
      return;
    }
    if (hasVariants && payload.variants.some((variant) => !variant.size && !variant.colour)) {
      setError(new Error('Each variant needs a size, colour, or both.'));
      return;
    }
    setSaving(true);
    try {
      await adminApi.saveProduct(token, payload, id, logout);
      setSuccess('Product saved successfully.');
      window.setTimeout(() => navigate('/admin/products'), 500);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSaving(false);
    }
  }

  function addVariant() {
    setForm((current) => ({
      ...current,
      variants: [...current.variants, { sku: '', size: '', colour: '', stock: 0 }],
    }));
  }
  function updateVariant(index, key, value) {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, position) =>
        position === index ? { ...variant, [key]: value } : variant
      ),
    }));
  }

  if (loading)
    return (
      <div className="admin-page">
        <AdminLoading label={editing ? 'Loading product…' : 'Loading categories…'} />
      </div>
    );
  if (editing && error && !form.name)
    return (
      <div className="admin-page">
        <AdminError error={error} onRetry={load} />
        <Link className="admin-button admin-button--light" to="/admin/products" onClick={() => form.images.forEach((image) => cleanupImage(image.url))}>
          Back to products
        </Link>
      </div>
    );

  return (
    <div className="admin-page">
      <Link className="admin-back-link" to="/admin/products" onClick={() => form.images.forEach((image) => cleanupImage(image.url))}>
        <ArrowLeft size={16} /> Back to products
      </Link>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">{editing ? 'CATALOGUE EDITOR' : 'NEW CATALOGUE ITEM'}</p>
          <h1>{editing ? 'Edit product' : 'Add product'}</h1>
          <p className="admin-page-subtitle">
            Fields marked required are needed to save this product.
          </p>
        </div>
      </div>
      {error && <AdminError error={error} />}
      {success && <AdminSuccess>{success}</AdminSuccess>}
      <form className="admin-product-form" onSubmit={submit}>
        <section className="admin-form-section">
          <div className="admin-form-section-head">
            <h2>Product details</h2>
            <p>Core information shown to customers.</p>
          </div>
          <div className="admin-form-grid">
            <label>
              Product name *
              <input
                value={form.name}
                onChange={(event) => {
                  const name = event.target.value;
                  set('name', name);
                  if (!slugEdited && !editing)
                    set(
                      'slug',
                      name
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                    );
                }}
                required
                maxLength={160}
              />
            </label>
            <label>
              Slug *
              <input
                value={form.slug}
                onChange={(event) => {
                  setSlugEdited(true);
                  set('slug', event.target.value);
                }}
                required
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                maxLength={160}
              />
              <small>Lowercase letters, numbers and hyphens.</small>
            </label>
            <label>
              SKU *
              <input
                value={form.sku}
                onChange={(event) => set('sku', event.target.value.toUpperCase())}
                required
                maxLength={80}
              />
            </label>
            <label>
              Category *
              <select
                value={form.category}
                onChange={(event) => set('category', event.target.value)}
                required
              >
                <option value="">Choose a category</option>
                {activeCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.status === 'inactive' ? ' (inactive)' : ''}
                  </option>
                ))}
              </select>
              {!activeCategories.length && (
                <small>Create a category before adding a product.</small>
              )}
            </label>
            <label>
              Subcategory
              <input
                value={form.subcategory}
                onChange={(event) => set('subcategory', event.target.value)}
                maxLength={100}
              />
            </label>
            <label>
              Badge (optional)
              <input
                placeholder="e.g. New arrival"
                value={form.badge}
                onChange={(event) => set('badge', event.target.value)}
                maxLength={50}
              />
            </label>
            <label className="admin-field-wide">
              Description *
              <textarea
                rows="5"
                value={form.description}
                onChange={(event) => set('description', event.target.value)}
                required
                maxLength={10000}
              />
            </label>
          </div>
        </section>
        <section className="admin-form-section">
          <div className="admin-form-section-head">
            <h2>Pricing & inventory</h2>
            <p>Stock values are managed by product or by variant.</p>
          </div>
          <div className="admin-form-grid">
            <label>
              Price (INR) *
              <input
                type="number"
                min="0"
                max="1000000000"
                step="0.01"
                value={form.price}
                onChange={(event) => set('price', event.target.value)}
                required
              />
            </label>
            <label>
              Original price (INR)
              <input
                type="number"
                min="0"
                max="1000000000"
                step="0.01"
                value={form.oldPrice}
                onChange={(event) => set('oldPrice', event.target.value)}
              />
              {editing && hasSavedOriginalPrice && (
                <small>The current API can update this value but cannot clear it.</small>
              )}
            </label>
            <label className="admin-field-wide admin-checkbox">
              <input
                type="checkbox"
                checked={hasVariants}
                onChange={(event) => {
                  setHasVariants(event.target.checked);
                  if (event.target.checked && !form.variants.length)
                    set('variants', [{ sku: '', size: '', colour: '', stock: 0 }]);
                }}
              />{' '}
              Track stock with size/colour variants
            </label>
            {!hasVariants && (
              <label>
                Available stock *
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  step="1"
                  value={form.stock}
                  onChange={(event) => set('stock', event.target.value)}
                  required
                />
              </label>
            )}
          </div>
          {hasVariants && (
            <div className="admin-variants">
              <div className="admin-variants-head">
                <strong>Variants</strong>
                <button
                  className="admin-button admin-button--light"
                  type="button"
                  onClick={addVariant}
                >
                  <Plus size={15} /> Add variant
                </button>
              </div>
              {form.variants.map((variant, index) => (
                <div className="admin-variant-row" key={index}>
                  <label>
                    Variant SKU
                    <input
                      value={variant.sku}
                      onChange={(event) =>
                        updateVariant(index, 'sku', event.target.value.toUpperCase())
                      }
                      required
                      maxLength={80}
                    />
                  </label>
                  <label>
                    Size
                    <input
                      value={variant.size}
                      onChange={(event) => updateVariant(index, 'size', event.target.value)}
                      maxLength={40}
                    />
                  </label>
                  <label>
                    Colour
                    <input
                      value={variant.colour}
                      onChange={(event) => updateVariant(index, 'colour', event.target.value)}
                      maxLength={60}
                    />
                  </label>
                  <label>
                    Stock
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={variant.stock}
                      onChange={(event) => updateVariant(index, 'stock', event.target.value)}
                      required
                    />
                  </label>
                  <button
                    className="admin-icon-button danger"
                    type="button"
                    aria-label="Remove variant"
                    onClick={() =>
                      set(
                        'variants',
                        form.variants.filter((_, position) => position !== index)
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="admin-form-section">
          <div className="admin-form-section-head">
            <h2>Images & options</h2>
            <p>The first image is the main product image. Add up to 19 gallery images.</p>
          </div>
          <div className="admin-form-grid">
            <label className="admin-field-wide">
              Main image from device
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => uploadMainImage(event.target.files?.[0])} disabled={uploadProgress !== null} />
            </label>
            <label className="admin-field-wide">
              Add gallery images from device
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple onChange={(event) => { uploadGalleryImages(event.target.files); event.target.value = ''; }} disabled={uploadProgress !== null || form.images.length >= 20} />
              {uploadProgress !== null && <small>Uploading images: {uploadProgress}%</small>}
            </label>
            <div className="admin-field-wide">
              <strong>Image preview and order</strong>
              <div className="admin-image-grid">
                {form.images.map((image, index) => (
                  <div className="admin-image-item" key={`${image.url}-${index}`}>
                    <img src={image.url} alt={image.altText || form.name} />
                    <small>{index === 0 ? 'Main image' : `Gallery image ${index}`}</small>
                    <div>
                      {index > 1 && <button type="button" disabled={uploadProgress !== null} className="admin-button admin-button--light" onClick={() => moveGalleryImage(index, -1)}>Move up</button>}{' '}
                      {index > 0 && index < form.images.length - 1 && <button type="button" disabled={uploadProgress !== null} className="admin-button admin-button--light" onClick={() => moveGalleryImage(index, 1)}>Move down</button>}{' '}
                      <button type="button" disabled={uploadProgress !== null} className="admin-button admin-button--light" onClick={() => removeImage(index)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <label className="admin-field-wide">
              Image URLs (first URL is main image)
              <textarea
                rows="4"
                placeholder="https://…"
                value={form.images.map((image) => image.url).join('\n')}
                onChange={(event) => setImageUrls(event.target.value)}
                disabled={uploadProgress !== null}
              />
              <small>Existing and manually entered HTTP(S) or root-relative URLs remain supported. Maximum 20 images.</small>
            </label>
            <label>
              Sizes
              <input
                placeholder="S, M, L"
                value={form.sizesText}
                onChange={(event) => set('sizesText', event.target.value)}
              />
            </label>
            <label>
              Colours
              <input
                placeholder="Ruby, Ivory"
                value={form.coloursText}
                onChange={(event) => set('coloursText', event.target.value)}
              />
              <small>Separate colour names with commas.</small>
            </label>
            <label className="admin-field-wide">
              Specifications
              <textarea
                rows="4"
                placeholder={'Fabric: Cotton\nCare: Hand wash'}
                value={form.specificationsText}
                onChange={(event) => set('specificationsText', event.target.value)}
              />
              <small>One “Name: Value” pair per line.</small>
            </label>
          </div>
          <div className="admin-checkbox-row">
            <label className="admin-checkbox">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(event) => set('isFeatured', event.target.checked)}
              />{' '}
              Featured product
            </label>
            <label className="admin-checkbox">
              <input
                type="checkbox"
                checked={form.isBestseller}
                onChange={(event) => set('isBestseller', event.target.checked)}
              />{' '}
              Bestseller
            </label>
            <label className="admin-checkbox">
              Visibility
              <select value={form.status} onChange={(event) => set('status', event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
        </section>
        <div className="admin-form-actions">
          <Link className="admin-button admin-button--light" to="/admin/products" onClick={() => form.images.forEach((image) => cleanupImage(image.url))}>
            Cancel
          </Link>
          <button
            className="admin-button admin-button--primary"
            disabled={saving || uploadProgress !== null || !categories.length}
          >
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
          </button>
        </div>
      </form>
    </div>
  );
}
