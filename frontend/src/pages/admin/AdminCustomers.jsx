import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Mail, MapPin, Phone, UsersRound, X } from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading } from '../../components/admin/AdminStates';
import './AdminCustomers.css';

const CUSTOMER_PAGE_SIZE = 12;
const HISTORY_PAGE_SIZE = 5;

function formatDate(value, includeTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    ...(includeTime ? { timeStyle: 'short' } : {}),
  }).format(date);
}

function money(amount, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function readableStatus(value = '') {
  return value.replaceAll('_', ' ');
}

function CustomerDetails({
  customer,
  customerLoading,
  customerError,
  onRetryCustomer,
  history,
  historyLoading,
  historyError,
  onRetryHistory,
  historyPage,
  onHistoryPage,
  onClose,
}) {
  return (
    <div
      className="admin-customer-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="admin-customer-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-customer-detail-title"
      >
        <header className="admin-customer-detail-head">
          <div>
            <p className="admin-eyebrow">CUSTOMER PROFILE</p>
            <h2 id="admin-customer-detail-title">{customer?.fullName || 'Customer details'}</h2>
            {customer && <p>Registered {formatDate(customer.createdAt)}</p>}
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close customer details">
            <X size={19} />
          </button>
        </header>

        <div className="admin-customer-detail-body">
          {!customer && customerLoading && <AdminLoading label="Loading customer details…" />}
          {!customer && customerError && <AdminError error={customerError} onRetry={onRetryCustomer} />}

          {customer && (
            <>
              {customerError && <AdminError error={customerError} onRetry={onRetryCustomer} />}
              <section className="admin-customer-section">
                <div className="admin-customer-profile-line">
                  <div className="admin-customer-avatar" aria-hidden="true">
                    {customer.fullName?.trim()?.[0]?.toUpperCase() || 'C'}
                  </div>
                  <div className="admin-customer-profile-copy">
                    <h3>{customer.fullName}</h3>
                    <span className={`admin-status ${customer.accountStatus}`}>{customer.accountStatus}</span>
                  </div>
                </div>
                <div className="admin-customer-contact-grid">
                  <div><Phone size={15} /><span>{customer.mobileNumber || 'Mobile not provided'}</span></div>
                  {customer.email && <div><Mail size={15} /><span>{customer.email}</span></div>}
                  <div><span>Created</span><strong>{formatDate(customer.createdAt, true)}</strong></div>
                  <div><span>Updated</span><strong>{formatDate(customer.updatedAt, true)}</strong></div>
                </div>
              </section>

              <section className="admin-customer-section">
                <div className="admin-customer-section-title">
                  <div><MapPin size={16} /><h3>Saved delivery addresses</h3></div>
                  <span>{customer.deliveryAddresses?.length || 0}</span>
                </div>
                {customer.deliveryAddresses?.length ? (
                  <div className="admin-customer-address-list">
                    {customer.deliveryAddresses.map((address) => (
                      <article className="admin-customer-address" key={address.id}>
                        <div className="admin-customer-address-heading">
                          <strong>{address.label || 'Delivery address'}</strong>
                          {address.isDefault && <span>Default</span>}
                        </div>
                        <p>{address.houseNameOrAddress}</p>
                        <p>{address.locality}</p>
                        <p>{[address.city, address.district].filter(Boolean).join(', ')}</p>
                        <p>{[address.state, address.pinCode].filter(Boolean).join(' – ')}</p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="admin-customer-muted">No saved delivery addresses.</p>
                )}
              </section>
            </>
          )}

          <section className="admin-customer-section admin-customer-history">
            <div className="admin-customer-section-title">
              <div><UsersRound size={16} /><h3>Linked order history</h3></div>
              {history && <span>{history.pagination.total}</span>}
            </div>
            {historyError && <AdminError error={historyError} onRetry={onRetryHistory} />}
            {historyLoading && !history && <AdminLoading label="Loading linked orders…" />}
            {historyLoading && history && <AdminLoading label="Loading order page…" />}
            {!historyLoading && history && history.items.length === 0 && !historyError && (
              <p className="admin-customer-muted">No orders are linked to this customer record.</p>
            )}
            {!historyLoading && history?.items?.length > 0 && (
              <>
                <div className="admin-customer-order-list">
                  {history.items.map((order) => (
                    <article className="admin-customer-order" key={order.id}>
                      <div className="admin-customer-order-heading">
                        <div><strong>{order.orderNumber}</strong><time dateTime={order.createdAt}>{formatDate(order.createdAt, true)}</time></div>
                        <strong>{money(order.total, order.currency)}</strong>
                      </div>
                      <div className="admin-customer-order-statuses">
                        <span className={`admin-customer-order-badge payment-${order.paymentStatus}`}>Payment: {readableStatus(order.paymentStatus)}</span>
                        <span className={`admin-customer-order-badge order-${order.status}`}>Order: {readableStatus(order.status)}</span>
                      </div>
                      <ul>
                        {(order.itemSummary || []).map((item, index) => (
                          <li key={`${item.sku}-${index}`}>
                            <span>{item.name || 'Item'}{item.sku ? ` · ${item.sku}` : ''}</span>
                            <strong>× {item.quantity}</strong>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
                {history.pagination.totalPages > 1 && (
                  <div className="admin-customer-history-pagination">
                    <span>Page {history.pagination.page} of {history.pagination.totalPages}</span>
                    <div>
                      <button
                        className="admin-button admin-button--light"
                        type="button"
                        disabled={historyPage <= 1 || historyLoading}
                        onClick={() => onHistoryPage(historyPage - 1)}
                      ><ChevronLeft size={15} /> Previous</button>
                      <button
                        className="admin-button admin-button--light"
                        type="button"
                        disabled={historyPage >= history.pagination.totalPages || historyLoading}
                        onClick={() => onHistoryPage(historyPage + 1)}
                      >Next <ChevronRight size={15} /></button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}

export default function AdminCustomers() {
  const { token, logout } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const [customerRetry, setCustomerRetry] = useState(0);
  const [historyRetry, setHistoryRetry] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit: CUSTOMER_PAGE_SIZE };
      if (query) params.search = query;
      if (status !== 'all') params.status = status;
      setResult(await adminApi.customers(token, params, logout));
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [token, logout, page, query, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    adminApi.customer(token, selectedId, logout)
      .then((response) => { if (active) setCustomer(response.customer); })
      .catch((requestError) => { if (active) setCustomerError(requestError); })
      .finally(() => { if (active) setCustomerLoading(false); });
    return () => { active = false; };
  }, [token, logout, selectedId, customerRetry]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    const params = { page: historyPage, limit: HISTORY_PAGE_SIZE };
    adminApi.customerOrders(token, selectedId, params, logout)
      .then((response) => { if (active) setHistory(response); })
      .catch((requestError) => { if (active) setHistoryError(requestError); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [token, logout, selectedId, historyPage, historyRetry]);

  const pagination = result?.pagination;
  const customers = result?.items || [];
  const range = useMemo(() => {
    if (!pagination?.total) return 'No customer records';
    const first = (pagination.page - 1) * pagination.limit + 1;
    const last = Math.min(pagination.page * pagination.limit, pagination.total);
    return `Showing ${first}–${last} of ${pagination.total} customers`;
  }, [pagination]);

  function openCustomer(id) {
    setSelectedId(id);
    setCustomer(null);
    setCustomerLoading(true);
    setCustomerError(null);
    setHistoryPage(1);
    setHistory(null);
    setHistoryLoading(true);
    setHistoryError(null);
  }

  function closeCustomer() {
    setSelectedId(null);
    setCustomer(null);
    setHistory(null);
    setCustomerError(null);
    setHistoryError(null);
  }

  function changeHistoryPage(nextPage) {
    setHistoryLoading(true);
    setHistoryError(null);
    setHistoryPage(nextPage);
  }

  function retryCustomer() {
    setCustomerLoading(true);
    setCustomerError(null);
    setCustomerRetry((value) => value + 1);
  }

  function retryHistory() {
    setHistoryLoading(true);
    setHistoryError(null);
    setHistoryRetry((value) => value + 1);
  }

  function submitSearch(event) {
    event.preventDefault();
    setQuery(search.trim());
    setPage(1);
  }

  function changeStatus(nextStatus) {
    setStatus(nextStatus);
    setPage(1);
  }

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">CUSTOMER MANAGEMENT</p>
          <h1>Customers</h1>
          <p className="admin-page-subtitle">Review customer records and their linked order history.</p>
        </div>
        <button className="admin-button admin-button--light" type="button" onClick={() => void load()} disabled={loading}>
          <UsersRound size={16} /> Refresh customers
        </button>
      </div>

      <div className="admin-toolbar admin-customers-toolbar">
        <form className="admin-search" onSubmit={submitSearch}>
          <input
            aria-label="Search customers by name, mobile number, or email"
            placeholder="Name, mobile number, or email"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="admin-button admin-button--light" type="submit">Search</button>
          {query && <button className="admin-button admin-button--quiet" type="button" onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>Clear</button>}
        </form>
        <label className="admin-filter">
          Account status
          <select value={status} onChange={(event) => changeStatus(event.target.value)}>
            <option value="all">All customers</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        {result && <span className="admin-result-count">{range}</span>}
      </div>

      {error && <AdminError error={error} onRetry={() => void load()} />}

      {loading && !result ? (
        <AdminLoading label="Loading customers…" />
      ) : loading ? (
        <AdminLoading label="Updating customer list…" />
      ) : result && customers.length ? (
        <>
          <section className="admin-customer-list" aria-label="Customers">
            {customers.map((record) => (
              <article className="admin-customer-card" key={record.id}>
                <div className="admin-customer-card-main">
                  <div className="admin-customer-avatar" aria-hidden="true">
                    {record.fullName?.trim()?.[0]?.toUpperCase() || 'C'}
                  </div>
                  <div className="admin-customer-card-copy">
                    <h2>{record.fullName}</h2>
                    <span className={`admin-status ${record.accountStatus}`}>{record.accountStatus}</span>
                  </div>
                </div>
                <div className="admin-customer-card-contact">
                  <div><Phone size={14} /><span>{record.mobileNumber || 'Mobile not provided'}</span></div>
                  {record.email && <div><Mail size={14} /><span>{record.email}</span></div>}
                </div>
                <div className="admin-customer-card-date">
                  <span>Registered</span>
                  <time dateTime={record.createdAt}>{formatDate(record.createdAt)}</time>
                </div>
                <button className="admin-button admin-button--light" type="button" onClick={() => openCustomer(record.id)}>
                  View customer
                </button>
              </article>
            ))}
          </section>
          <div className="admin-pagination">
            <span>{range} · Page {pagination.page} of {Math.max(pagination.totalPages, 1)}</span>
            <div>
              <button className="admin-button admin-button--light" type="button" disabled={pagination.page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
                <ChevronLeft size={16} /> Previous
              </button>
              <button className="admin-button admin-button--light" type="button" disabled={pagination.page >= pagination.totalPages || loading} onClick={() => setPage((current) => current + 1)}>
                Next <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        !error && (
          <div className="admin-empty">
            <span><UsersRound size={20} /></span>
            <h2>{query || status !== 'all' ? 'No matching customers' : 'No customer records yet'}</h2>
            <p>{query || status !== 'all' ? 'Try another search or account status.' : 'Customer records will appear here when created through a customer workflow.'}</p>
            {(query || status !== 'all') && (
              <button className="admin-button admin-button--light" type="button" onClick={() => { setSearch(''); setQuery(''); changeStatus('all'); }}>
                Clear search and filters
              </button>
            )}
          </div>
        )
      )}

      {selectedId && (
        <CustomerDetails
          customer={customer}
          customerLoading={customerLoading}
          customerError={customerError}
          onRetryCustomer={retryCustomer}
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          onRetryHistory={retryHistory}
          historyPage={historyPage}
          onHistoryPage={changeHistoryPage}
          onClose={closeCustomer}
        />
      )}
    </div>
  );
}
