import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, PackageCheck, Search, ShoppingBag, X } from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading, AdminSuccess } from '../../components/admin/AdminStates';
import './AdminOrders.css';

const PAGE_SIZE = 12;
const NEXT_STATUS = {
  confirmed: 'processing',
  processing: 'shipped',
  shipped: 'delivered',
};

const money = (amount, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

const statusLabel = (status = '') => status.replaceAll('_', ' ');

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function itemCount(order) {
  return (order.items || []).reduce((count, item) => count + (Number(item.quantity) || 0), 0);
}

function OrderDetails({ order, onClose, onStatusUpdate, busy, error, loading, onRetry }) {
  const nextStatus = NEXT_STATUS[order?.status];
  const address = order?.deliveryAddress || {};
  const addressLines = [
    address.houseNameOrAddress,
    address.locality,
    [address.city, address.district].filter(Boolean).join(', '),
    [address.state, address.pinCode].filter(Boolean).join(' – '),
    address.countryCode,
  ].filter(Boolean);

  return (
    <div
      className="admin-order-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="admin-order-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-order-detail-title"
      >
        <header className="admin-order-detail-head">
          <div>
            <p className="admin-eyebrow">ORDER DETAILS</p>
            <h2 id="admin-order-detail-title">{order?.orderNumber || 'Order details'}</h2>
            {order && <p>Placed {formatDate(order.createdAt)}</p>}
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close order details">
            <X size={19} />
          </button>
        </header>

        {!order ? (
          <div className="admin-order-detail-body">
            {loading ? <AdminLoading label="Loading order details…" /> : <AdminError error={error} onRetry={onRetry} />}
          </div>
        ) : (
          <div className="admin-order-detail-body">
            {error && <AdminError error={error} onRetry={onRetry} />}
            <section className="admin-order-detail-section">
              <h3>Customer</h3>
              <p className="admin-order-customer-name">{order.customer?.name || 'Guest customer'}</p>
              <p>{order.customer?.mobileNumber || 'Mobile not provided'}</p>
              {order.customer?.email && <p>{order.customer.email}</p>}
            </section>

            <section className="admin-order-detail-section">
              <h3>Delivery address</h3>
              {addressLines.length ? (
                <address>{addressLines.map((line, index) => <span key={`${line}-${index}`}>{line}</span>)}</address>
              ) : (
                <p>Address not available.</p>
              )}
            </section>

            <section className="admin-order-detail-section">
              <h3>Items <span>{itemCount(order)} total</span></h3>
              <div className="admin-order-items">
                {(order.items || []).map((item, index) => (
                  <article className="admin-order-item" key={`${item.productId}-${item.sku}-${index}`}>
                    <div className="admin-order-item-copy">
                      <strong>{item.name || 'Product'}</strong>
                      <small>SKU {item.sku || '—'}</small>
                      {(item.size || item.colour) && (
                        <small>{[item.size, item.colour].filter(Boolean).join(' · ')}</small>
                      )}
                      <small>Qty {item.quantity} × {money(item.unitPrice, order.currency)}</small>
                    </div>
                    <strong>{money((Number(item.unitPrice) || 0) * (Number(item.quantity) || 0), order.currency)}</strong>
                  </article>
                ))}
              </div>
            </section>

            <section className="admin-order-detail-section admin-order-totals" aria-label="Order totals">
              <div><span>Subtotal</span><strong>{money(order.subtotal, order.currency)}</strong></div>
              <div><span>Shipping charge</span><strong>{money(order.shippingCharge, order.currency)}</strong></div>
              <div><span>Discount</span><strong>−{money(order.discountAmount, order.currency)}</strong></div>
              <div><span>Tax</span><strong>{money(order.taxAmount, order.currency)}</strong></div>
              <div className="admin-order-grand-total"><span>Total</span><strong>{money(order.payableAmount, order.currency)}</strong></div>
            </section>

            <section className="admin-order-detail-section admin-order-payment-summary">
              <div><span>Payment</span><span className={`admin-order-badge payment-${order.paymentStatus}`}>{statusLabel(order.paymentStatus)}</span></div>
              <div><span>Order status</span><span className={`admin-order-badge order-${order.status}`}>{statusLabel(order.status)}</span></div>
            </section>

            {nextStatus && (
              <section className="admin-order-update">
                <div>
                  <h3>Fulfilment status</h3>
                  <p>Move this paid order to {statusLabel(nextStatus)}.</p>
                </div>
                <button
                  className="admin-button admin-button--primary"
                  type="button"
                  disabled={busy || order.paymentStatus !== 'paid'}
                  onClick={() => onStatusUpdate(order, nextStatus)}
                >
                  <PackageCheck size={16} />
                  {busy ? 'Updating…' : `Mark ${statusLabel(nextStatus)}`}
                </button>
              </section>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminOrders() {
  const { token, logout } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit: PAGE_SIZE };
      if (query) params.search = query;
      setResult(await adminApi.orders(token, params, logout));
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout, page, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const pagination = result?.pagination;
  const orders = result?.items || [];
  const shownRange = useMemo(() => {
    if (!pagination?.total) return 'No orders';
    const first = (pagination.page - 1) * pagination.limit + 1;
    const last = Math.min(pagination.page * pagination.limit, pagination.total);
    return `Showing ${first}–${last} of ${pagination.total} orders`;
  }, [pagination]);

  async function openOrder(orderId) {
    setDetail({ id: orderId, order: null });
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await adminApi.order(token, orderId, logout);
      setDetail({ id: orderId, order: response.order });
    } catch (requestError) {
      setDetailError(requestError);
    } finally {
      setDetailLoading(false);
    }
  }

  async function refreshSelectedOrder() {
    if (!detail?.id) return;
    setDetailLoading(true);
    setDetailError(null);
    setStatusError(null);
    try {
      const response = await adminApi.order(token, detail.id, logout);
      setDetail({ id: detail.id, order: response.order });
    } catch (requestError) {
      setDetailError(requestError);
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateStatus(order, status) {
    setStatusBusy(true);
    setStatusError(null);
    setNotice('');
    try {
      const response = await adminApi.orderStatus(token, order.id, status, logout);
      setDetail((current) => current?.id === order.id ? { ...current, order: response.order } : current);
      setNotice(`Order ${order.orderNumber} moved to ${statusLabel(response.order.status)}.`);
      await load();
    } catch (requestError) {
      setStatusError(requestError);
    } finally {
      setStatusBusy(false);
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    const nextQuery = search.trim();
    setNotice('');
    if (nextQuery === query && page === 1) {
      void load();
      return;
    }
    setQuery(nextQuery);
    setPage(1);
  }

  function clearSearch() {
    setSearch('');
    setQuery('');
    setPage(1);
  }

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">ORDER MANAGEMENT</p>
          <h1>Orders</h1>
          <p className="admin-page-subtitle">Review guest purchases, payment state and fulfilment progress.</p>
        </div>
        <button className="admin-button admin-button--light" type="button" onClick={() => void load()} disabled={loading}>
          <ShoppingBag size={16} /> Refresh orders
        </button>
      </div>

      <div className="admin-toolbar admin-orders-toolbar">
        <form className="admin-search" onSubmit={submitSearch}>
          <Search size={17} aria-hidden="true" />
          <input
            aria-label="Search orders by order number or customer"
            placeholder="Order number or customer"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="admin-button admin-button--light" type="submit">Search</button>
          {query && <button className="admin-button admin-button--quiet" type="button" onClick={clearSearch}>Clear</button>}
        </form>
        {result && <span className="admin-result-count">{shownRange}</span>}
      </div>

      {notice && <AdminSuccess>{notice}</AdminSuccess>}
      {error && <AdminError error={error} onRetry={() => void load()} />}

      {loading && !result ? (
        <AdminLoading label="Loading orders…" />
      ) : loading ? (
        <AdminLoading label="Updating order list…" />
      ) : result && orders.length ? (
        <>
          <section className="admin-order-list" aria-label="Orders">
            {orders.map((order) => (
              <article className="admin-order-card" key={order.id}>
                <header className="admin-order-card-head">
                  <div>
                    <span className="admin-order-card-label">Order</span>
                    <h2>{order.orderNumber}</h2>
                  </div>
                  <time dateTime={order.createdAt}>{formatDate(order.createdAt)}</time>
                </header>
                <div className="admin-order-card-customer">
                  <strong>{order.customer?.name || 'Guest customer'}</strong>
                  <span>{order.customer?.mobileNumber || 'Mobile not provided'}</span>
                </div>
                <div className="admin-order-card-stats">
                  <div><span>Items</span><strong>{itemCount(order)}</strong></div>
                  <div><span>Total</span><strong>{money(order.payableAmount, order.currency)}</strong></div>
                  <div><span>Payment</span><span className={`admin-order-badge payment-${order.paymentStatus}`}>{statusLabel(order.paymentStatus)}</span></div>
                  <div><span>Order status</span><span className={`admin-order-badge order-${order.status}`}>{statusLabel(order.status)}</span></div>
                </div>
                <footer className="admin-order-card-foot">
                  <span>{order.items?.length || 0} line item{order.items?.length === 1 ? '' : 's'}</span>
                  <button className="admin-button admin-button--light" type="button" onClick={() => void openOrder(order.id)}>
                    <Eye size={15} /> View order
                  </button>
                </footer>
              </article>
            ))}
          </section>
          <div className="admin-pagination">
            <span>{shownRange} · Page {pagination.page} of {Math.max(pagination.totalPages, 1)}</span>
            <div>
              <button
                className="admin-button admin-button--light"
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((current) => current - 1)}
              ><ChevronLeft size={16} /> Previous</button>
              <button
                className="admin-button admin-button--light"
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((current) => current + 1)}
              >Next <ChevronRight size={16} /></button>
            </div>
          </div>
        </>
      ) : (
        !error && (
          <div className="admin-empty">
            <span><ShoppingBag size={20} /></span>
            <h2>{query ? 'No matching orders' : 'No orders yet'}</h2>
            <p>{query ? 'Try another order number or customer name.' : 'Orders will appear here after customers place them.'}</p>
            {query && <button className="admin-button admin-button--light" type="button" onClick={clearSearch}>Clear search</button>}
          </div>
        )
      )}

      {detail && (
        <OrderDetails
          order={detail.order}
          onClose={() => { setDetail(null); setDetailError(null); setStatusError(null); }}
          onStatusUpdate={updateStatus}
          busy={statusBusy}
          error={detailError || statusError}
          loading={detailLoading}
          onRetry={() => void refreshSelectedOrder()}
        />
      )}
    </div>
  );
}
