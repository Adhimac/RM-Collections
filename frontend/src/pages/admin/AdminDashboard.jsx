import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Package,
  Tags,
  IndianRupee,
  ShoppingBag,
  UsersRound,
  RotateCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading } from '../../components/admin/AdminStates';

export default function AdminDashboard() {
  const { token, logout } = useAdminAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [products, categories] = await Promise.all([
        adminApi.products(token, { page: 1, limit: 1, status: 'all' }, logout),
        adminApi.categories(token, { page: 1, limit: 1, status: 'all' }, logout),
      ]);
      setData({ products: products.pagination.total, categories: categories.pagination.total });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const cards = [
    {
      label: 'Catalogue products',
      value: data?.products ?? '—',
      icon: Package,
      link: '/admin/products',
      action: 'Manage products',
      available: true,
    },
    {
      label: 'Categories',
      value: data?.categories ?? '—',
      icon: Tags,
      link: '/admin/categories',
      action: 'Manage categories',
      available: true,
    },
    { label: 'Revenue', value: 'Not available', icon: IndianRupee, unavailable: true },
    { label: 'Orders', value: 'Not available', icon: ShoppingBag, unavailable: true },
    { label: 'Customers', value: 'Not available', icon: UsersRound, unavailable: true },
  ];

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">STORE OVERVIEW</p>
          <h1>Dashboard</h1>
          <p className="admin-page-subtitle">A clear view of your catalogue and store workspace.</p>
        </div>
        <button className="admin-button admin-button--light" onClick={load}>
          <RotateCw size={16} /> Refresh
        </button>
      </div>
      {error && <AdminError error={error} onRetry={load} />}
      {loading && !data ? (
        <AdminLoading label="Loading store overview…" />
      ) : (
        <>
          <section className="admin-metric-grid" aria-label="Store metrics">
            {cards.map(({ label, value, icon: Icon, link, action, unavailable }) => (
              <article
                className={`admin-metric-card${unavailable ? ' is-unavailable' : ''}`}
                key={label}
              >
                <div className="admin-metric-top">
                  <span>{label}</span>
                  <span className="admin-metric-icon">
                    <Icon size={19} />
                  </span>
                </div>
                <strong>{value}</strong>
                {unavailable ? (
                  <small>Not yet implemented</small>
                ) : (
                  <Link to={link}>
                    {action}
                    <ArrowUpRight size={14} />
                  </Link>
                )}
              </article>
            ))}
          </section>
          <section className="admin-overview-panel">
            <div>
              <p className="admin-eyebrow">CATALOGUE</p>
              <h2>Keep your collection current</h2>
              <p>Update product details, stock and visibility from the catalogue tools.</p>
            </div>
            <div className="admin-overview-actions">
              <Link className="admin-button admin-button--primary" to="/admin/products/add">
                Add product
              </Link>
              <Link className="admin-button admin-button--light" to="/admin/categories">
                Manage categories
              </Link>
            </div>
          </section>
          <p className="admin-data-note">
            Product and category counts are retrieved from the admin catalogue API. Revenue, order
            and customer data are not available in the current backend.
          </p>
        </>
      )}
    </div>
  );
}
