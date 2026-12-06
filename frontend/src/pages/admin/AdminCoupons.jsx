import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgePercent, Check, ChevronLeft, ChevronRight, Clock3, Eye, Pencil,
  Plus, Search, ShieldCheck, TicketPercent, X,
} from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { adminApi } from '../../services/adminApi';
import { AdminError, AdminLoading, AdminSuccess } from '../../components/admin/AdminStates';
import './AdminCoupons.css';

const PAGE_SIZE = 12;
const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0);
const dateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};
const discountLabel = (coupon) => coupon.discountType === 'percentage'
  ? `${coupon.discountValue}% off${coupon.maximumDiscountAmount == null ? '' : ` · cap ${money(coupon.maximumDiscountAmount)}`}`
  : `${money(coupon.discountValue)} off`;

function localDateTime(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function blankForm() {
  const start = new Date();
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    code: '', description: '', discountType: 'percentage', discountValue: '',
    applicableTo: 'entire_store', applicableProducts: [], minimumOrderValue: '0',
    maximumDiscountAmount: '', startAt: localDateTime(start), expiresAt: localDateTime(end),
    totalUsageLimit: '', perCustomerUsageLimit: '', isActive: true,
  };
}

function toForm(coupon) {
  return {
    code: coupon.code ?? '', description: coupon.description ?? '',
    discountType: coupon.discountType ?? 'percentage', discountValue: String(coupon.discountValue ?? ''),
    applicableTo: coupon.applicableTo ?? 'entire_store',
    applicableProducts: (coupon.applicableProducts ?? []).map(String),
    minimumOrderValue: String(coupon.minimumOrderValue ?? 0),
    maximumDiscountAmount: coupon.maximumDiscountAmount == null ? '' : String(coupon.maximumDiscountAmount),
    startAt: localDateTime(coupon.startAt), expiresAt: localDateTime(coupon.expiresAt),
    totalUsageLimit: coupon.totalUsageLimit == null ? '' : String(coupon.totalUsageLimit),
    perCustomerUsageLimit: coupon.perCustomerUsageLimit == null ? '' : String(coupon.perCustomerUsageLimit),
    isActive: Boolean(coupon.isActive),
  };
}

function CouponForm({ couponId, token, logout, onCancel, onSaved }) {
  const editing = Boolean(couponId);
  const [form, setForm] = useState(blankForm);
  const [initialCoupon, setInitialCoupon] = useState(null);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [productResult, setProductResult] = useState(null);
  const [loading, setLoading] = useState(editing);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productError, setProductError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const loadCoupon = useCallback(async () => {
    if (!couponId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await adminApi.coupon(token, couponId, logout);
      const data = response.coupon;
      setInitialCoupon(data);
      setForm(toForm(data));
      const ids = (data.applicableProducts ?? []).map(String);
      if (ids.length) {
        const products = await Promise.all(ids.map(async (id) => {
          try { return (await adminApi.product(token, id, logout)).product; }
          catch { return { id, name: 'Unavailable product', sku: '' }; }
        }));
        setSelectedProducts(products);
      }
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [couponId, token, logout]);

  useEffect(() => { const timer = window.setTimeout(loadCoupon, 0); return () => window.clearTimeout(timer); }, [loadCoupon]);

  const loadProducts = useCallback(async () => {
    if (form.applicableTo !== 'selected_products') return;
    setProductsLoading(true);
    setProductError(null);
    try {
      setProductResult(await adminApi.products(token, {
        page: productPage, limit: 8, status: 'active', ...(productQuery ? { search: productQuery } : {}),
      }, logout));
    } catch (requestError) {
      setProductError(requestError);
    } finally {
      setProductsLoading(false);
    }
  }, [form.applicableTo, token, logout, productPage, productQuery]);

  useEffect(() => { const timer = window.setTimeout(loadProducts, 0); return () => window.clearTimeout(timer); }, [loadProducts]);

  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const toggleProduct = (product) => {
    const id = String(product.id);
    const selected = form.applicableProducts.includes(id);
    setForm((current) => ({
      ...current,
      applicableProducts: selected ? current.applicableProducts.filter((item) => item !== id) : [...current.applicableProducts, id],
    }));
    setSelectedProducts((current) => selected
      ? current.filter((item) => String(item.id) !== id)
      : [...current.filter((item) => String(item.id) !== id), product]);
  };

  function validate() {
    const code = form.code.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(code)) return 'Enter a coupon code with up to 40 letters, digits, underscores or hyphens.';
    const value = Number(form.discountValue);
    if (!Number.isFinite(value) || value <= 0 || (form.discountType === 'percentage' && value > 100)) return 'Enter a valid positive discount value. Percentage discounts cannot exceed 100%.';
    const minimum = Number(form.minimumOrderValue);
    if (!Number.isFinite(minimum) || minimum < 0 || Math.round(minimum * 100) !== minimum * 100) return 'Minimum order value must be a valid INR amount with up to two decimals.';
    if (form.discountType === 'percentage' && form.maximumDiscountAmount !== '') {
      const cap = Number(form.maximumDiscountAmount);
      if (!Number.isFinite(cap) || cap < 0 || Math.round(cap * 100) !== cap * 100) return 'Maximum discount cap must be a valid INR amount.';
    }
    if (initialCoupon?.maximumDiscountAmount != null && (form.discountType === 'fixed' || form.maximumDiscountAmount === ''))
      return 'The existing coupon API does not support clearing a maximum discount cap or switching a capped coupon to a fixed discount. Keep the percentage discount and set a cap value.';
    for (const [field, label] of [['totalUsageLimit', 'Global usage limit'], ['perCustomerUsageLimit', 'Per-customer usage limit']]) {
      if (form[field] !== '' && (!Number.isSafeInteger(Number(form[field])) || Number(form[field]) < 1)) return `${label} must be a positive whole number or left empty.`;
    }
    const allocatedUses = (initialCoupon?.reservedCount ?? 0) + (initialCoupon?.redeemedCount ?? 0);
    if (form.totalUsageLimit !== '' && Number(form.totalUsageLimit) < allocatedUses)
      return `Global usage limit cannot be below ${allocatedUses} currently allocated uses (reserved plus redeemed).`;
    if (form.applicableTo === 'selected_products' && !form.applicableProducts.length) return 'Select at least one product for this coupon.';
    const start = new Date(form.startAt);
    const expires = new Date(form.expiresAt);
    if (!form.startAt || !form.expiresAt || !Number.isFinite(start.getTime()) || !Number.isFinite(expires.getTime())) return 'Enter valid start and expiry dates and times.';
    if (expires <= start) return 'Expiry date and time must be after the start.';
    return '';
  }

  async function submit(event) {
    event.preventDefault();
    setError(null);
    const validationMessage = validate();
    if (validationMessage) { setError(new Error(validationMessage)); return; }
    if (!window.confirm(editing ? 'Save these coupon changes?' : 'Create this coupon?')) return;
    const payload = {
      code: form.code.trim().toUpperCase(), description: form.description.trim(),
      discountType: form.discountType, discountValue: Number(form.discountValue),
      applicableTo: form.applicableTo,
      applicableProducts: form.applicableTo === 'selected_products' ? form.applicableProducts : [],
      minimumOrderValue: Number(form.minimumOrderValue),
      startAt: new Date(form.startAt).toISOString(), expiresAt: new Date(form.expiresAt).toISOString(),
      isActive: form.isActive,
    };
    for (const field of ['totalUsageLimit', 'perCustomerUsageLimit']) {
      if (form[field] !== '') payload[field] = Number(form[field]);
      else if (editing && initialCoupon?.[field] != null) payload[field] = null;
    }
    if (form.discountType === 'percentage' && form.maximumDiscountAmount !== '')
      payload.maximumDiscountAmount = Number(form.maximumDiscountAmount);
    setSaving(true);
    try {
      await adminApi.saveCoupon(token, payload, couponId, logout);
      onSaved(editing ? 'Coupon changes saved.' : 'Coupon created.');
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-coupon-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel(); }}>
      <section className="admin-coupon-dialog admin-coupon-editor" role="dialog" aria-modal="true" aria-labelledby="coupon-editor-title">
        <header className="admin-coupon-dialog-head">
          <div><p className="admin-eyebrow">COUPON MANAGEMENT</p><h2 id="coupon-editor-title">{editing ? 'Edit coupon' : 'Create coupon'}</h2><p>Set the offer terms and eligibility rules.</p></div>
          <button className="admin-icon-button" type="button" onClick={onCancel} aria-label="Close coupon form"><X size={19} /></button>
        </header>
        {loading ? <div className="admin-coupon-dialog-body"><AdminLoading label="Loading coupon…" /></div> : (
          <form className="admin-coupon-form" onSubmit={submit}>
            <div className="admin-coupon-dialog-body">
              {error && <AdminError error={error} onRetry={editing && !form.code ? loadCoupon : undefined} />}
              <section className="admin-coupon-form-section">
                <div className="admin-coupon-section-heading"><span>01</span><div><h3>Offer details</h3><p>Choose the customer facing code and discount.</p></div></div>
                <div className="admin-coupon-fields">
                  <label className="admin-coupon-field"><span>Coupon code <b>*</b></span><input autoComplete="off" maxLength={40} value={form.code} onChange={(event) => set('code', event.target.value.toUpperCase())} placeholder="e.g. ROSE20" required /></label>
                  <label className="admin-coupon-field"><span>Description</span><input maxLength={500} value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="Optional note for administrators" /></label>
                  <label className="admin-coupon-field"><span>Discount type <b>*</b></span><select value={form.discountType} onChange={(event) => set('discountType', event.target.value)}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></label>
                  <label className="admin-coupon-field"><span>{form.discountType === 'percentage' ? 'Percentage off' : 'Amount off (INR)'} <b>*</b></span><input type="number" min="0.01" max={form.discountType === 'percentage' ? '100' : undefined} step="0.01" inputMode="decimal" value={form.discountValue} onChange={(event) => set('discountValue', event.target.value)} placeholder={form.discountType === 'percentage' ? '10' : '100.00'} required /></label>
                  {form.discountType === 'percentage' && <label className="admin-coupon-field"><span>Maximum discount cap (INR)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={form.maximumDiscountAmount} onChange={(event) => set('maximumDiscountAmount', event.target.value)} placeholder="No cap" /></label>}
                  <label className="admin-coupon-field"><span>Minimum order value (INR)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={form.minimumOrderValue} onChange={(event) => set('minimumOrderValue', event.target.value)} required /></label>
                </div>
              </section>

              <section className="admin-coupon-form-section">
                <div className="admin-coupon-section-heading"><span>02</span><div><h3>Product eligibility</h3><p>Shipping charges are not discounted.</p></div></div>
                <label className="admin-coupon-field admin-coupon-field--wide"><span>Applies to <b>*</b></span><select value={form.applicableTo} onChange={(event) => { set('applicableTo', event.target.value); setProductPage(1); }}><option value="entire_store">Entire store</option><option value="selected_products">Selected products</option></select></label>
                {form.applicableTo === 'selected_products' && (
                  <div className="admin-coupon-product-picker">
                    <div className="admin-coupon-picker-head"><strong>Select products</strong><span>{form.applicableProducts.length} selected</span></div>
                    <label className="admin-search admin-coupon-picker-search"><Search size={16} /><input aria-label="Search products" placeholder="Search active products" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} /><button type="button" className="admin-button admin-button--light" onClick={() => { setProductPage(1); setProductQuery(productSearch.trim()); }}>Search</button></label>
                    {selectedProducts.length > 0 && <div className="admin-coupon-selected-list" aria-label="Selected products">{selectedProducts.map((product) => <span key={product.id}><Check size={13} />{product.name}<button type="button" aria-label={`Remove ${product.name}`} onClick={() => toggleProduct(product)}><X size={13} /></button></span>)}</div>}
                    {productError && <AdminError error={productError} onRetry={loadProducts} />}
                    {productsLoading ? <AdminLoading label="Loading products…" /> : productResult?.items?.length ? <div className="admin-coupon-product-list">{productResult.items.map((product) => {
                      const checked = form.applicableProducts.includes(String(product.id));
                      return <label className="admin-coupon-product-option" key={product.id}><input type="checkbox" checked={checked} onChange={() => toggleProduct(product)} /><span><strong>{product.name}</strong><small>{product.sku} · {money(product.price)}</small></span>{checked && <Check size={16} />}</label>;
                    })}</div> : <p className="admin-coupon-muted">{productQuery ? 'No active products match this search.' : 'No active products are available.'}</p>}
                    {productResult?.pagination?.totalPages > 1 && <div className="admin-coupon-picker-pagination"><span>Page {productResult.pagination.page} of {productResult.pagination.totalPages}</span><div><button className="admin-icon-button" type="button" aria-label="Previous products" disabled={!productResult.pagination.hasPreviousPage || productsLoading} onClick={() => setProductPage((page) => page - 1)}><ChevronLeft size={17} /></button><button className="admin-icon-button" type="button" aria-label="Next products" disabled={!productResult.pagination.hasNextPage || productsLoading} onClick={() => setProductPage((page) => page + 1)}><ChevronRight size={17} /></button></div></div>}
                  </div>
                )}
              </section>

              <section className="admin-coupon-form-section">
                <div className="admin-coupon-section-heading"><span>03</span><div><h3>Timing and usage</h3><p>Limits count reserved and completed uses separately.</p></div></div>
                <div className="admin-coupon-fields">
                  <label className="admin-coupon-field"><span>Starts at <b>*</b></span><input type="datetime-local" step="60" value={form.startAt} onChange={(event) => set('startAt', event.target.value)} required /></label>
                  <label className="admin-coupon-field"><span>Expires at <b>*</b></span><input type="datetime-local" step="60" value={form.expiresAt} onChange={(event) => set('expiresAt', event.target.value)} required /></label>
                  <label className="admin-coupon-field"><span>Total usage limit</span><input type="number" min="1" step="1" inputMode="numeric" value={form.totalUsageLimit} onChange={(event) => set('totalUsageLimit', event.target.value)} placeholder="Unlimited" /><small>Includes open reservations and redeemed uses.</small></label>
                  <label className="admin-coupon-field"><span>Per-customer usage limit</span><input type="number" min="1" step="1" inputMode="numeric" value={form.perCustomerUsageLimit} onChange={(event) => set('perCustomerUsageLimit', event.target.value)} placeholder="Unlimited" /><small>Enforced only for verified customer identities.</small></label>
                </div>
                {initialCoupon && <p className="admin-coupon-limit-note">This coupon currently has {initialCoupon.reservedCount ?? 0} reserved use{initialCoupon.reservedCount === 1 ? '' : 's'} and {initialCoupon.redeemedCount ?? 0} redeemed use{initialCoupon.redeemedCount === 1 ? '' : 's'}. The global limit cannot be lower than their combined count. Per-customer limit changes are checked by the server against each verified customer’s usage.</p>}
                <aside className="admin-coupon-identity-note"><ShieldCheck size={17} /><span>Guest phone numbers and email addresses are not used as customer identities. Guest checkouts cannot enforce per-customer limits.</span></aside>
                <label className="admin-coupon-active-control"><input type="checkbox" checked={form.isActive} onChange={(event) => set('isActive', event.target.checked)} /><span><strong>Coupon active</strong><small>Inactive coupons cannot be newly reserved.</small></span></label>
              </section>
            </div>
            <footer className="admin-coupon-dialog-foot"><button type="button" className="admin-button admin-button--light" onClick={onCancel} disabled={saving}>Cancel</button><button type="submit" className="admin-button admin-button--primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create coupon'}</button></footer>
          </form>
        )}
      </section>
    </div>
  );
}

function CouponDetails({ couponId, token, logout, onClose, onEdit }) {
  const [coupon, setCoupon] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setCoupon((await adminApi.coupon(token, couponId, logout)).coupon); }
    catch (requestError) { setError(requestError); }
    finally { setLoading(false); }
  }, [couponId, token, logout]);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load]);

  return (
    <div className="admin-coupon-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="admin-coupon-dialog admin-coupon-details" role="dialog" aria-modal="true" aria-labelledby="coupon-details-title">
        <header className="admin-coupon-dialog-head"><div><p className="admin-eyebrow">COUPON DETAILS</p><h2 id="coupon-details-title">{coupon?.code || 'Coupon details'}</h2><p>Current terms and usage counts.</p></div><button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close coupon details"><X size={19} /></button></header>
        <div className="admin-coupon-dialog-body">
          {loading && <AdminLoading label="Loading coupon details…" />}
          {error && <AdminError error={error} onRetry={load} />}
          {coupon && <>
            <div className="admin-coupon-detail-banner"><span className="admin-coupon-detail-icon"><TicketPercent size={21} /></span><div><strong>{discountLabel(coupon)}</strong><p>{coupon.description || 'No description provided.'}</p></div><span className={`admin-status ${coupon.isActive ? 'active' : 'inactive'}`}>{coupon.isActive ? 'Active' : 'Inactive'}</span></div>
            <div className="admin-coupon-detail-grid">
              <div><span>Applicability</span><strong>{coupon.applicableTo === 'entire_store' ? 'Entire store' : `${coupon.applicableProducts?.length || 0} selected product${coupon.applicableProducts?.length === 1 ? '' : 's'}`}</strong></div>
              <div><span>Minimum order</span><strong>{money(coupon.minimumOrderValue)}</strong></div>
              <div><span>Starts</span><strong>{dateTime(coupon.startAt)}</strong></div>
              <div><span>Expires</span><strong>{dateTime(coupon.expiresAt)}</strong></div>
              <div><span>Global usage limit</span><strong>{coupon.totalUsageLimit ?? 'Unlimited'}</strong></div>
              <div><span>Per-customer limit</span><strong>{coupon.perCustomerUsageLimit ?? 'Unlimited'}</strong></div>
              <div><span>Terms revision</span><strong>{coupon.revision}</strong></div>
            </div>
            <div className="admin-coupon-usage-grid"><article><span>Reserved</span><strong>{coupon.reservedCount ?? 0}</strong><small>Checkout holds; not completed purchases</small></article><article><span>Redeemed</span><strong>{coupon.redeemedCount ?? 0}</strong><small>Completed coupon redemptions</small></article></div>
            <aside className="admin-coupon-identity-note"><ShieldCheck size={17} /><span>Per-customer limits apply only to verified customer identities. Guest contact details are not used for identity or usage reporting.</span></aside>
            {coupon.applicableTo === 'selected_products' && <div className="admin-coupon-detail-products"><h3>Eligible product IDs</h3><p>{(coupon.applicableProducts || []).join(' · ') || 'No product references'}</p></div>}
          </>}
        </div>
        <footer className="admin-coupon-dialog-foot"><button type="button" className="admin-button admin-button--light" onClick={onClose}>Close</button>{coupon && <button type="button" className="admin-button admin-button--primary" onClick={() => onEdit(coupon)}><Pencil size={15} /> Edit coupon</button>}</footer>
      </section>
    </div>
  );
}

export default function AdminCoupons() {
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
  const [modal, setModal] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setResult(await adminApi.coupons(token, { page, limit: PAGE_SIZE, status, ...(query ? { search: query } : {}) }, logout)); }
    catch (requestError) { setError(requestError); }
    finally { setLoading(false); }
  }, [token, logout, page, status, query]);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load, refreshKey]);

  async function changeStatus(coupon) {
    const isActive = !coupon.isActive;
    const message = isActive
      ? `Activate ${coupon.code}? New checkout reservations will be allowed while its dates and limits permit.`
      : `Deactivate ${coupon.code}? Existing reservations will remain valid.`;
    if (!window.confirm(message)) return;
    setBusyId(coupon.id); setError(null); setNotice('');
    try { await adminApi.couponStatus(token, coupon.id, isActive, logout); setNotice(`Coupon ${isActive ? 'activated' : 'deactivated'}.`); await load(); }
    catch (requestError) { setError(requestError); }
    finally { setBusyId(''); }
  }

  const range = useMemo(() => {
    const pagination = result?.pagination;
    if (!pagination?.total) return 'No coupons found';
    return `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total} coupons`;
  }, [result]);

  return (
    <div className="admin-page admin-coupons-page">
      <div className="admin-page-heading"><div><p className="admin-eyebrow">SALES & PROMOTIONS</p><h1>Coupons</h1><p className="admin-page-subtitle">Create offers, define eligibility, and track held versus redeemed uses.</p></div><button className="admin-button admin-button--primary" type="button" onClick={() => setModal({ type: 'create' })}><Plus size={17} /> Create coupon</button></div>
      <div className="admin-coupon-overview"><div><span className="admin-coupon-overview-icon"><TicketPercent size={18} /></span><span><small>Coupon codes</small><strong>{result?.pagination?.total ?? '—'}</strong></span></div><p><Clock3 size={15} /> Reserved uses are checkout holds, not completed purchases.</p></div>
      <div className="admin-toolbar admin-coupon-toolbar">
        <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}><Search size={17} /><input aria-label="Search coupons" placeholder="Search code or description" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="admin-button admin-button--light" type="submit">Search</button></form>
        <label className="admin-filter">Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All coupons</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
      </div>
      {notice && <AdminSuccess>{notice}</AdminSuccess>}
      {error && <AdminError error={error} onRetry={load} />}
      {loading && !result ? <AdminLoading label="Loading coupons…" /> : result?.items?.length ? <>
        <div className="admin-table-wrap admin-coupon-table-wrap"><table className="admin-table admin-coupon-table"><thead><tr><th>Coupon</th><th>Discount</th><th>Applies to</th><th>Schedule</th><th>Usage</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{result.items.map((coupon) => <tr key={coupon.id}>
          <td><div className="admin-coupon-code-cell"><strong>{coupon.code}</strong><small>{coupon.description || 'No description'}</small></div></td>
          <td><span className="admin-coupon-discount"><BadgePercent size={15} />{discountLabel(coupon)}</span></td>
          <td><span className="admin-coupon-applicability">{coupon.applicableTo === 'entire_store' ? 'Entire store' : `${coupon.applicableProducts?.length || 0} products`}</span></td>
          <td><span className="admin-coupon-schedule"><strong>{dateTime(coupon.startAt)}</strong><small>until {dateTime(coupon.expiresAt)}</small></span></td>
          <td><span className="admin-coupon-usage"><b>{coupon.reservedCount ?? 0}</b><small>reserved</small><i>/</i><b>{coupon.redeemedCount ?? 0}</b><small>redeemed</small></span><small className="admin-coupon-limit">Limit: {coupon.totalUsageLimit ?? 'Unlimited'}</small></td>
          <td><span className={`admin-status ${coupon.isActive ? 'active' : 'inactive'}`}>{coupon.isActive ? 'Active' : 'Inactive'}</span></td>
          <td><div className="admin-row-actions"><button className="admin-icon-button" type="button" onClick={() => setModal({ type: 'details', id: coupon.id })} title="View details" aria-label={`View ${coupon.code}`}><Eye size={16} /></button><button className="admin-icon-button" type="button" onClick={() => setModal({ type: 'edit', id: coupon.id })} title="Edit coupon" aria-label={`Edit ${coupon.code}`}><Pencil size={16} /></button><button className="admin-button admin-button--quiet admin-coupon-toggle" type="button" disabled={busyId === coupon.id} onClick={() => changeStatus(coupon)}>{busyId === coupon.id ? 'Saving…' : coupon.isActive ? 'Deactivate' : 'Activate'}</button></div></td>
        </tr>)}</tbody></table></div>
        <div className="admin-pagination"><span>{range} · Page {result.pagination.page} of {Math.max(result.pagination.totalPages, 1)}</span><div><button className="admin-button admin-button--light" disabled={!result.pagination.hasPreviousPage || loading} onClick={() => setPage((current) => current - 1)}><ChevronLeft size={16} /> Previous</button><button className="admin-button admin-button--light" disabled={!result.pagination.hasNextPage || loading} onClick={() => setPage((current) => current + 1)}>Next <ChevronRight size={16} /></button></div></div>
      </> : !error && <div className="admin-empty"><span><TicketPercent size={21} /></span><h2>{query || status !== 'all' ? 'No matching coupons' : 'No coupons created'}</h2><p>{query || status !== 'all' ? 'Try changing the search or status filter.' : 'Create a coupon to offer a discount to your customers.'}</p>{query || status !== 'all' ? <button className="admin-button admin-button--light" type="button" onClick={() => { setSearch(''); setQuery(''); setStatus('all'); setPage(1); }}>Clear filters</button> : <button className="admin-button admin-button--primary" type="button" onClick={() => setModal({ type: 'create' })}><Plus size={16} /> Create first coupon</button>}</div>}
      {modal?.type === 'details' && <CouponDetails couponId={modal.id} token={token} logout={logout} onClose={() => setModal(null)} onEdit={(coupon) => setModal({ type: 'edit', id: coupon.id })} />}
      {(modal?.type === 'create' || modal?.type === 'edit') && <CouponForm key={`${modal.type}-${modal.id || 'new'}`} couponId={modal.id} token={token} logout={logout} onCancel={() => setModal(null)} onSaved={(message) => { setModal(null); setNotice(message); setPage(1); setQuery(''); setSearch(''); setRefreshKey((current) => current + 1); }} />}
    </div>
  );
}
