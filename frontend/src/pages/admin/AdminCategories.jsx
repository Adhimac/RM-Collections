import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Eye, Trash2, X, Search } from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading, AdminSuccess } from '../../components/admin/AdminStates';

const empty = {
  name: '',
  slug: '',
  description: '',
  image: '',
  status: 'active',
  displayOrder: '0',
};

function CategoryEditor({ category, onClose, onSave, saving, token, logout }) {
  const [form, setForm] = useState(
    category
      ? {
          name: category.name,
          slug: category.slug,
          description: category.description || '',
          image: category.image || '',
          status: category.status,
          displayOrder: String(category.displayOrder ?? 0),
        }
      : empty
  );
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function cleanupImage(url) {
    if (url) adminApi.cleanupUploadedAsset(token, url, logout).catch(() => {});
  }
  function closeEditor() {
    cleanupImage(form.image);
    onClose();
  }
  async function uploadImage(file) {
    if (!file) return;
    setUploadError(null);
    setUploadProgress(0);
    try {
      const result = await adminApi.uploadCategoryImage(token, file, setUploadProgress, logout);
      if (form.image && form.image !== result.image.secure_url) cleanupImage(form.image);
      set('image', result.image.secure_url);
    } catch (error) {
      setUploadError(error);
    } finally {
      setUploadProgress(null);
    }
  }
  function submit(event) {
    event.preventDefault();
    onSave(
      {
        name: form.name.trim(),
        slug: form.slug.trim().toLowerCase(),
        description: form.description.trim(),
        image: form.image.trim(),
        status: form.status,
        displayOrder: Number(form.displayOrder),
      },
      category?.id
    );
  }
  return (
    <div
      className="admin-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeEditor();
      }}
    >
      <section
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-modal-title"
      >
        <header>
          <div>
            <p className="admin-eyebrow">CATALOGUE ORGANIZATION</p>
            <h2 id="category-modal-title">{category ? 'Edit category' : 'Add category'}</h2>
          </div>
          <button type="button" className="admin-icon-button" onClick={closeEditor} aria-label="Close">
            <X size={19} />
          </button>
        </header>
        <form className="admin-form" onSubmit={submit}>
          <label>
            Category name *
            <input
              required
              maxLength={100}
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
            />
          </label>
          <label>
            Slug *
            <input
              required
              maxLength={120}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              value={form.slug}
              onChange={(event) => set('slug', event.target.value)}
            />
            <small>Lowercase letters, numbers and hyphens.</small>
          </label>
          <label>
            Description
            <textarea
              rows="3"
              maxLength={2000}
              value={form.description}
              onChange={(event) => set('description', event.target.value)}
            />
          </label>
          <label>
            Image URL
            <input
              type="url"
              maxLength={2048}
              value={form.image}
              onChange={(event) => {
                if (form.image !== event.target.value) cleanupImage(form.image);
                set('image', event.target.value);
              }}
              placeholder="https://…"
              disabled={uploadProgress !== null}
            />
          </label>
          <label>
            Upload image from device
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              disabled={uploadProgress !== null}
              onChange={(event) => {
                uploadImage(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            {uploadProgress !== null && <small>Uploading: {uploadProgress}%</small>}
          </label>
          {uploadError && <p className="admin-alert admin-alert--error" role="alert">{uploadError.message}</p>}
          {form.image && (
            <div className="admin-category-image-preview">
              <img src={form.image} alt="Category preview" />
              <button type="button" disabled={uploadProgress !== null} className="admin-button admin-button--light" onClick={() => { cleanupImage(form.image); set('image', ''); }}>
                Remove image
              </button>
            </div>
          )}
          <div className="admin-form-grid">
            <label>
              Display order
              <input
                type="number"
                min="0"
                max="1000000"
                step="1"
                value={form.displayOrder}
                onChange={(event) => set('displayOrder', event.target.value)}
              />
            </label>
            <label>
              Status
              <select value={form.status} onChange={(event) => set('status', event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
          <footer className="admin-form-actions">
            <button type="button" className="admin-button admin-button--light" onClick={closeEditor}>
              Cancel
            </button>
            <button className="admin-button admin-button--primary" disabled={saving || uploadProgress !== null}>
              {saving ? 'Saving…' : category ? 'Save category' : 'Create category'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

export default function AdminCategories() {
  const { token, logout } = useAdminAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminApi.categories(
        token,
        { page: 1, limit: 100, status: 'all', ...(query ? { search: query } : {}) },
        logout
      );
      setItems(result.items);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout, query]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function save(payload, id) {
    setSaving(true);
    setError(null);
    setNotice('');
    try {
      await adminApi.saveCategory(token, payload, id, logout);
      setModal(null);
      setNotice(id ? 'Category updated.' : 'Category created.');
      await load();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSaving(false);
    }
  }
  async function changeStatus(category) {
    setBusyId(category.id);
    setError(null);
    setNotice('');
    try {
      await adminApi.categoryStatus(
        token,
        category.id,
        category.status === 'active' ? 'inactive' : 'active',
        logout
      );
      setNotice('Category status updated.');
      await load();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setBusyId('');
    }
  }
  async function remove(category) {
    if (
      !window.confirm(
        `Delete category “${category.name}”? Categories referenced by products cannot be deleted.`
      )
    )
      return;
    setBusyId(category.id);
    setError(null);
    setNotice('');
    try {
      await adminApi.deleteCategory(token, category.id, logout);
      setNotice('Category deleted.');
      await load();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">CATALOGUE ORGANIZATION</p>
          <h1>Categories</h1>
          <p className="admin-page-subtitle">
            Arrange and control the categories shown in your storefront.
          </p>
        </div>
        <button
          className="admin-button admin-button--primary"
          onClick={() => setModal({ category: null })}
        >
          <Plus size={17} /> Add category
        </button>
      </div>
      <div className="admin-toolbar">
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Search size={17} />
          <input
            aria-label="Search categories"
            placeholder="Search category names"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="admin-button admin-button--light">Search</button>
        </form>
        <span className="admin-result-count">{items.length} shown</span>
      </div>
      {notice && <AdminSuccess>{notice}</AdminSuccess>}
      {error && <AdminError error={error} onRetry={load} />}
      {loading && !items.length ? (
        <AdminLoading label="Loading categories…" />
      ) : items.length ? (
        <div className="admin-category-grid">
          {items.map((category) => (
            <article className="admin-category-card" key={category.id}>
              <div className="admin-category-image">
                {category.image ? (
                  <img src={category.image} alt="" loading="lazy" />
                ) : (
                  <span>RM</span>
                )}
                <span className={`admin-status ${category.status}`}>{category.status}</span>
              </div>
              <div className="admin-category-copy">
                <div>
                  <h2>{category.name}</h2>
                  <small>
                    /{category.slug} · Display order {category.displayOrder}
                  </small>
                </div>
                <p>{category.description || 'No description added.'}</p>
                <div className="admin-category-actions">
                  <button
                    className="admin-button admin-button--light"
                    onClick={() => setModal({ category })}
                  >
                    <Pencil size={15} /> Edit
                  </button>
                  <button
                    className="admin-icon-button"
                    disabled={busyId === category.id}
                    onClick={() => changeStatus(category)}
                    aria-label={`${category.status === 'active' ? 'Deactivate' : 'Activate'} ${category.name}`}
                    title={category.status === 'active' ? 'Deactivate' : 'Activate'}
                  >
                    <Eye size={16} />
                  </button>
                  <button
                    className="admin-icon-button danger"
                    disabled={busyId === category.id}
                    onClick={() => remove(category)}
                    aria-label={`Delete ${category.name}`}
                    title="Delete category"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        !error && (
          <div className="admin-empty">
            <span>
              <Search size={20} />
            </span>
            <h2>{query ? 'No matching categories' : 'No categories yet'}</h2>
            <p>
              {query
                ? 'Try another search or clear it.'
                : 'Create a category before adding products.'}
            </p>
            <button
              className="admin-button admin-button--primary"
              onClick={() => setModal({ category: null })}
            >
              <Plus size={17} /> Add category
            </button>
          </div>
        )
      )}
      {modal && (
        <CategoryEditor
          key={modal.category?.id || 'new'}
          category={modal.category}
          onClose={() => setModal(null)}
          onSave={save}
          saving={saving}
          token={token}
          logout={logout}
        />
      )}
    </div>
  );
}
