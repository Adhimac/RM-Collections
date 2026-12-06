import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading } from '../../components/admin/AdminStates';

const money = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

export default function AdminProducts() {
  const { token, logout } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(
        await adminApi.products(
          token,
          { page, limit: 12, status, ...(query ? { search: query } : {}) },
          logout
        )
      );
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout, page, query, status]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function updateStatus(product) {
    setBusyId(product.id);
    setError(null);
    setNotice('');
    try {
      await adminApi.productStatus(
        token,
        product.id,
        product.status === 'active' ? 'inactive' : 'active',
        logout
      );
      setNotice('Product visibility updated.');
      await load();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setBusyId('');
    }
  }
  async function deactivate(product) {
    if (
      !window.confirm(
        `Deactivate “${product.name}”? This keeps the product record for future reference.`
      )
    )
      return;
    setBusyId(product.id);
    setError(null);
    setNotice('');
    try {
      await adminApi.deleteProduct(token, product.id, logout);
      setNotice('Product deactivated.');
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
          <p className="admin-eyebrow">CATALOGUE</p>
          <h1>Products</h1>
          <p className="admin-page-subtitle">
            Manage product information, inventory and storefront visibility.
          </p>
        </div>
        <Link to="/admin/products/add" className="admin-button admin-button--primary">
          <Plus size={17} /> Add product
        </Link>
      </div>
      <div className="admin-toolbar">
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setQuery(search.trim());
          }}
        >
          <Search size={17} />
          <input
            aria-label="Search products"
            placeholder="Search name, SKU or slug"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="admin-button admin-button--light">Search</button>
        </form>
        <label className="admin-filter">
          Status
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All products</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>
      {notice && (
        <p className="admin-inline-success" role="status">
          {notice}
        </p>
      )}
      {error && <AdminError error={error} onRetry={load} />}
      {loading && !result ? (
        <AdminLoading label="Loading products…" />
      ) : result?.items?.length ? (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((product) => {
                  const image = product.images?.[0]?.url;
                  const stock = product.variants?.length
                    ? product.variants.reduce((total, variant) => total + variant.stock, 0)
                    : product.stock;
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="admin-product-cell">
                          {image ? (
                            <img src={image} alt="" loading="lazy" />
                          ) : (
                            <span className="admin-product-placeholder">RM</span>
                          )}
                          <span>
                            <strong>{product.name}</strong>
                            <small>{product.slug}</small>
                          </span>
                        </div>
                      </td>
                      <td>{product.sku}</td>
                      <td>{product.category?.name || '—'}</td>
                      <td>{money(product.price)}</td>
                      <td>{stock ?? '—'}</td>
                      <td>
                        <span className={`admin-status ${product.status}`}>{product.status}</span>
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <Link
                            to={`/admin/products/edit/${product.id}`}
                            className="admin-icon-button"
                            title="Edit product"
                            aria-label={`Edit ${product.name}`}
                          >
                            <Pencil size={16} />
                          </Link>
                          <button
                            className="admin-icon-button"
                            disabled={busyId === product.id}
                            onClick={() => updateStatus(product)}
                            title={product.status === 'active' ? 'Deactivate' : 'Activate'}
                            aria-label={`${product.status === 'active' ? 'Deactivate' : 'Activate'} ${product.name}`}
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            className="admin-icon-button danger"
                            disabled={busyId === product.id}
                            onClick={() => deactivate(product)}
                            title="Deactivate product"
                            aria-label={`Deactivate ${product.name}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <span>
              {result.pagination.total} product{result.pagination.total === 1 ? '' : 's'} · Page{' '}
              {result.pagination.page} of {Math.max(result.pagination.totalPages, 1)}
            </span>
            <div>
              <button
                className="admin-button admin-button--light"
                disabled={!result.pagination.hasPreviousPage || loading}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft size={16} /> Previous
              </button>
              <button
                className="admin-button admin-button--light"
                disabled={!result.pagination.hasNextPage || loading}
                onClick={() => setPage((value) => value + 1)}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        !error && (
          <div className="admin-empty">
            <span>
              <ShieldAlert size={20} />
            </span>
            <h2>{query ? 'No matching products' : 'No products yet'}</h2>
            <p>
              {query
                ? 'Try another search term or clear your search.'
                : 'Products added here will appear in the catalogue once activated.'}
            </p>
            {query ? (
              <button
                className="admin-button admin-button--light"
                onClick={() => {
                  setSearch('');
                  setQuery('');
                }}
              >
                Clear search
              </button>
            ) : (
              <Link className="admin-button admin-button--primary" to="/admin/products/add">
                <Plus size={17} /> Add first product
              </Link>
            )}
          </div>
        )
      )}
    </div>
  );
}
