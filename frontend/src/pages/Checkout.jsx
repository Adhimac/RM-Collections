import { useEffect, useRef, useState } from 'react';
import { Check, LockKeyhole, ShieldCheck, Tag, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useCart from '../hooks/useCart';
import { authorizeGuestCheckout, createGuestOrder, validateGuestCoupon } from '../services/checkoutApi';
import { createSingleFlightGate } from '../services/singleFlight';
import './Checkout.css';

const emptyGuestDetails = {
  fullName: '',
  mobileNumber: '',
  email: '',
  address: '',
  locality: '',
  city: '',
  district: '',
  state: '',
  pinCode: '',
};

const formatPrice = (price) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(price);

const optionLabel = (option) => (typeof option === 'string' ? option : option.name);

function readBuyNowItem(routeState) {
  const request = routeState?.checkoutItem;
  const product = request?.product;
  const quantity = request?.quantity;
  if (
    !product ||
    typeof product.id !== 'string' ||
    typeof product.name !== 'string' ||
    !Number.isFinite(product.price) ||
    product.isDemo ||
    !Number.isInteger(quantity) ||
    quantity < 1
  )
    return null;

  const sizes = Array.isArray(product.sizes) ? product.sizes.map(optionLabel) : [];
  const colours = Array.isArray(product.colors) ? product.colors.map(optionLabel) : [];
  const size = request.size ?? null;
  const color = request.color ?? null;
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const selectedVariant = variants.find(
    (variant) => (!variant.size || variant.size === size) && (!variant.color || variant.color === color)
  );
  if (
    (sizes.length && !sizes.includes(size)) ||
    (colours.length && !colours.includes(color)) ||
    (variants.length && (!selectedVariant || quantity > selectedVariant.stock)) ||
    (!variants.length && Number.isFinite(product.stock) && quantity > product.stock)
  )
    return null;
  return { ...product, size, color, quantity };
}

function toOrderItems(items) {
  return items.map((item) => {
    const variant = (item.variants || []).find(
      (candidate) =>
        (!candidate.size || candidate.size === item.size) &&
        (!candidate.color || candidate.color === item.color)
    );
    return {
      productId: item.id,
      quantity: item.quantity,
      ...(item.size ? { size: item.size } : {}),
      ...(item.color ? { colour: item.color } : {}),
      ...(variant?.sku ? { variantSku: variant.sku } : {}),
    };
  });
}

function CheckoutOrderSummary({ items, total, appliedCoupon, couponInput, couponBusy, couponError, couponMessage, onCouponChange, onApplyCoupon, onRemoveCoupon, orderBusy }) {
  const preview = appliedCoupon?.preview;
  return (
    <aside className="guest-checkout-summary" aria-labelledby="checkout-summary-heading">
      <h2 id="checkout-summary-heading">Order summary</h2>
      <div className="guest-checkout-summary-items">
        {items.map((item, index) => (
          <article
            className="guest-checkout-summary-item"
            key={`${item.id}-${item.size ?? ''}-${item.color ?? ''}-${index}`}
          >
            <div className="guest-checkout-summary-image">
              {item.image ? <img src={item.image} alt="" /> : <span aria-hidden="true">{item.name}</span>}
              <span className="guest-checkout-summary-quantity">{item.quantity}</span>
            </div>
            <div className="guest-checkout-summary-copy">
              <h3>{item.name}</h3>
              {item.size && <p>Size: {item.size}</p>}
              {item.color && <p>Colour: {item.color}</p>}
              <span>{formatPrice(item.price * item.quantity)}</span>
            </div>
          </article>
        ))}
      </div>
      <section className="guest-checkout-coupon" aria-label="Apply a coupon">
        <div className="guest-checkout-coupon-heading"><Tag size={16} /><div><strong>Have a coupon?</strong><small>Enter a code to preview your savings.</small></div></div>
        {appliedCoupon ? (
          <div className="guest-checkout-coupon-applied" role="status">
            <span><Check size={15} /><strong>{appliedCoupon.code}</strong><small>Applied</small></span>
            <button type="button" onClick={onRemoveCoupon} disabled={couponBusy || orderBusy} aria-label="Remove coupon"><X size={15} /> Remove</button>
          </div>
        ) : (
          <form className="guest-checkout-coupon-form" onSubmit={onApplyCoupon}>
            <label className="sr-only" htmlFor="checkout-coupon-code">Coupon code</label>
            <input id="checkout-coupon-code" autoComplete="off" maxLength={40} placeholder="Enter coupon code" value={couponInput} onChange={onCouponChange} disabled={couponBusy || orderBusy} />
            <button type="submit" disabled={couponBusy || orderBusy || !couponInput.trim()}>{couponBusy ? 'Checking…' : 'Apply'}</button>
          </form>
        )}
        {couponError && <p className="guest-checkout-coupon-error" role="alert">{couponError}</p>}
        {couponMessage && !couponError && <p className="guest-checkout-coupon-message" role="status">{couponMessage}</p>}
      </section>
      <div className="guest-checkout-summary-total">
        <div className="guest-checkout-summary-lines">
          <span>Merchandise subtotal</span><strong>{formatPrice(preview?.subtotal ?? total)}</strong>
          {preview && <><span>Coupon discount <small>{appliedCoupon.code}</small></span><strong className="has-coupon-discount">−{formatPrice(preview.discountAmount)}</strong></>}
          <span>Shipping charge</span><strong>{preview ? formatPrice(preview.shippingCharge) : 'Calculated at order creation'}</strong>
          <span>Tax</span><strong>{preview ? formatPrice(preview.taxAmount) : 'Calculated at order creation'}</strong>
        </div>
        <div className="guest-checkout-summary-payable"><span>{preview ? 'Final payable amount' : 'Estimated merchandise total'}</span><strong>{preview ? formatPrice(preview.payableAmount) : formatPrice(total)}</strong></div>
      </div>
      <p className="guest-checkout-shipping-note">{preview ? 'Coupon totals are calculated by the server and will be revalidated when you create your order.' : 'Final shipping, tax and payable amount are calculated by the server before payment.'}</p>
    </aside>
  );
}

const validIndianMobile = (value) => {
  const compact = value.replace(/[\s()-]/g, '');
  const localNumber = compact.startsWith('+91') ? compact.slice(3) : compact;
  return /^[6-9]\d{9}$/.test(localNumber);
};

export default function Checkout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { items: cartItems } = useCart();
  const isBuyNow = location.state?.checkoutMode === 'buy-now';
  const buyNowItem = isBuyNow ? readBuyNowItem(location.state) : null;
  const items = isBuyNow ? (buyNowItem ? [buyNowItem] : []) : cartItems;
  const estimatedTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const orderItems = toOrderItems(items);
  const itemsFingerprint = JSON.stringify(orderItems);
  const [guest, setGuest] = useState(emptyGuestDetails);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);
  const [hasPendingOrderAttempt, setHasPendingOrderAttempt] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [couponMessage, setCouponMessage] = useState('');
  const submissionGate = useRef(null);
  const pendingOrderAttempt = useRef(null);
  const checkoutAuthorization = useRef('');
  const couponGate = useRef(false);
  const guestRevision = useRef(0);
  const currentItemsFingerprint = useRef(itemsFingerprint);
  currentItemsFingerprint.current = itemsFingerprint;
  if (submissionGate.current == null) submissionGate.current = createSingleFlightGate();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (appliedCoupon && appliedCoupon.fingerprint !== itemsFingerprint) {
        setAppliedCoupon(null);
        setCouponError('');
        setCouponMessage('Your cart changed. Apply the coupon again to refresh its validation.');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [itemsFingerprint, appliedCoupon]);

  function updateGuestField(event) {
    const { name, value } = event.target;
    setGuest((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: '' }));
    setError('');
    guestRevision.current += 1;
    if (checkoutAuthorization.current) {
      checkoutAuthorization.current = '';
      setAppliedCoupon(null);
      setCouponMessage('Checkout details changed. Apply the coupon again to validate it for these details.');
    }
  }

  function guestPayload() {
    return {
      fullName: guest.fullName.trim(),
      mobileNumber: guest.mobileNumber.trim(),
      ...(guest.email.trim() ? { email: guest.email.trim() } : {}),
      deliveryAddress: {
        address: guest.address.trim(), locality: guest.locality.trim(), city: guest.city.trim(),
        district: guest.district.trim(), state: guest.state.trim(), pinCode: guest.pinCode.trim(),
      },
    };
  }

  async function authorizationForCurrentGuest() {
    if (checkoutAuthorization.current) return checkoutAuthorization.current;
    const auth = await authorizeGuestCheckout(guestPayload());
    checkoutAuthorization.current = auth.checkoutAuthorization;
    return auth.checkoutAuthorization;
  }

  function changeCouponInput(event) {
    setCouponInput(event.target.value.toUpperCase());
    if (appliedCoupon) setAppliedCoupon(null);
    setCouponError('');
    setCouponMessage('');
  }

  async function applyCoupon(event) {
    event.preventDefault();
    if (couponGate.current || hasPendingOrderAttempt) return;
    couponGate.current = true;
    setCouponBusy(true);
    setAppliedCoupon(null);
    setCouponError('');
    setCouponMessage('');
    try {
      const code = couponInput.trim().toUpperCase();
      if (!code) throw new Error('Enter a coupon code.');
      if (!validateGuest()) throw new Error('Complete the required delivery details before applying a coupon.');
      const fingerprint = itemsFingerprint;
      const currentGuestRevision = guestRevision.current;
      const authToken = await authorizationForCurrentGuest();
      if (guestRevision.current !== currentGuestRevision) {
        checkoutAuthorization.current = '';
        throw new Error('Checkout details changed during validation. Apply the coupon again.');
      }
      const preview = await validateGuestCoupon(authToken, code, orderItems);
      if (currentItemsFingerprint.current !== fingerprint || checkoutAuthorization.current !== authToken || guestRevision.current !== currentGuestRevision)
        throw new Error('Your checkout details or cart changed during validation. Apply the coupon again.');
      setAppliedCoupon({ code: preview.couponCode || code, preview, fingerprint });
      setCouponInput(preview.couponCode || code);
      setCouponMessage(preview.message || 'Coupon applied.');
    } catch (requestError) {
      setCouponError(requestError.message || 'Coupon validation could not be completed.');
      if (requestError.code === 'CHECKOUT_AUTHORIZATION_EXPIRED' || requestError.code === 'CHECKOUT_AUTHORIZATION_INVALID')
        checkoutAuthorization.current = '';
    } finally {
      couponGate.current = false;
      setCouponBusy(false);
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
    setCouponMessage('Coupon removed.');
  }

  function validateGuest() {
    const errors = {};
    for (const [name, label] of [
      ['fullName', 'Enter your full name.'],
      ['mobileNumber', 'Enter your mobile number.'],
      ['address', 'Enter your house name and address.'],
      ['locality', 'Enter your locality.'],
      ['city', 'Enter your city.'],
      ['district', 'Enter your district.'],
      ['state', 'Enter your state.'],
      ['pinCode', 'Enter your six-digit PIN code.'],
    ]) {
      if (!guest[name].trim()) errors[name] = label;
    }
    if (guest.fullName.trim().length > 120) errors.fullName = 'Name must be 120 characters or fewer.';
    if (guest.mobileNumber.trim() && !validIndianMobile(guest.mobileNumber)) {
      errors.mobileNumber = 'Enter a valid 10-digit Indian mobile number.';
    }
    if (guest.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email.trim())) {
      errors.email = 'Enter a valid email address or leave it empty.';
    }
    if (guest.pinCode.trim() && !/^\d{6}$/.test(guest.pinCode.trim())) {
      errors.pinCode = 'Enter a valid six-digit PIN code.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function submitCheckout(event) {
    event.preventDefault();
    if (!submissionGate.current.tryAcquire()) return;
    setError('');
    const currentCoupon = appliedCoupon?.fingerprint === itemsFingerprint ? appliedCoupon : null;
    if (!pendingOrderAttempt.current && couponInput.trim() && !currentCoupon) {
      setCouponError('Apply the coupon again for the current cart, or clear the code before continuing.');
      submissionGate.current.release();
      return;
    }
    if (!pendingOrderAttempt.current && !validateGuest()) {
      submissionGate.current.release();
      return;
    }
    setBusy(true);
    setStatus(pendingOrderAttempt.current ? 'Recovering your existing order...' : 'Securing your guest checkout...');
    let attempt = pendingOrderAttempt.current;
    try {
      if (!attempt) {
        const authToken = await authorizationForCurrentGuest();
        if (currentItemsFingerprint.current !== itemsFingerprint)
          throw new Error('Your cart changed. Review the order summary and validate the coupon again.');
        attempt = {
          checkoutAuthorization: authToken,
          items: orderItems,
          ...(currentCoupon ? { couponCode: currentCoupon.code } : {}),
        };
        pendingOrderAttempt.current = attempt;
        setHasPendingOrderAttempt(true);
      }
      setStatus('Validating stock and creating your order...');
      const result = await createGuestOrder(attempt.checkoutAuthorization, attempt.items, attempt.couponCode);
      pendingOrderAttempt.current = null;
      setHasPendingOrderAttempt(false);
      checkoutAuthorization.current = '';
      setAppliedCoupon(null);
      setCreatedOrder(result.order);
      try {
        window.sessionStorage.setItem(
          `rose-order-mode:${result.order.orderNumber}`,
          isBuyNow ? 'buy-now' : 'cart'
        );
      } catch {
        // Checkout continues if browser session storage is unavailable.
      }
      try {
        navigate(`/order-confirmation/${encodeURIComponent(result.order.orderNumber)}`, {
          replace: true,
          state: { buyNow: isBuyNow },
        });
      } catch {
        setError('Your order was created. Open the order confirmation link below to continue.');
        setBusy(false);
      }
    } catch (checkoutError) {
      const couponRejected = attempt?.couponCode && checkoutError.status >= 400 && (
        checkoutError.code?.startsWith('COUPON_') ||
        ['INVALID_COUPON_CODE', 'VERIFIED_CUSTOMER_REQUIRED', 'INVALID_ORDER_TOTAL'].includes(checkoutError.code)
      );
      if (couponRejected) {
        pendingOrderAttempt.current = null;
        setHasPendingOrderAttempt(false);
        setAppliedCoupon(null);
        setCouponError(checkoutError.message);
        setCouponMessage('The coupon was revalidated when placing the order. Remove it or apply it again before retrying.');
        setError('');
        setStatus('The order was not created. Update the coupon selection and retry.');
        setBusy(false);
        return;
      }
      setError(checkoutError.message);
      setStatus(
        pendingOrderAttempt.current
          ? 'The order response was not confirmed. Retry safely to recover the same order.'
          : 'Checkout could not be completed. Review the details and retry.'
      );
      setBusy(false);
    } finally {
      submissionGate.current.release();
    }
  }

  const currentAppliedCoupon = appliedCoupon?.fingerprint === itemsFingerprint ? appliedCoupon : null;

  if (items.length === 0 && !createdOrder) {
    const message = isBuyNow
      ? 'This Buy Now checkout session is missing or invalid. Return to the product page and try again.'
      : 'Your shopping bag is empty. Add an item before continuing to checkout.';
    return (
      <section className="guest-checkout-page section">
        <div className="container">
          <div className="guest-checkout-empty">
            <span className="eyebrow">Guest checkout</span>
            <h1>Checkout is not ready</h1>
            <p>{message}</p>
            <Link className="button guest-checkout-primary" to={isBuyNow ? '/shop' : '/cart'}>
              {isBuyNow ? 'Browse products' : 'Return to your bag'}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (createdOrder) {
    return (
      <section className="guest-checkout-page section">
        <div className="container">
          <div className="guest-checkout-empty">
            <span className="eyebrow">Order created</span>
            <h1>Continue to your order</h1>
            <p>{error || 'Your order is ready. Payment and confirmation are handled on the secure order page.'}</p>
            <Link
              className="button guest-checkout-primary"
              to={`/order-confirmation/${encodeURIComponent(createdOrder.orderNumber)}`}
            >
              View order status
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="guest-checkout-page section">
      <div className="container">
        <header className="guest-checkout-heading">
          <span className="eyebrow">Secure guest checkout</span>
          <h1>Delivery details</h1>
          <p>No account, password, registration, or mobile verification is needed.</p>
        </header>
        <div className="guest-checkout-layout">
          <div className="guest-checkout-steps">
            <form className="guest-checkout-card" onSubmit={submitCheckout} noValidate>
              <div className="guest-checkout-card-heading">
                <span>01</span>
                <div>
                  <h2>Your details</h2>
                  <p>Enter the contact and delivery details for this order. Mobile and email are not verified.</p>
                </div>
              </div>
              <fieldset className="guest-checkout-fields" disabled={busy || hasPendingOrderAttempt}>
                <label className="guest-checkout-field guest-checkout-field-full">
                  <span>Full name <b aria-hidden="true">*</b></span>
                  <input autoComplete="name" name="fullName" value={guest.fullName} onChange={updateGuestField} aria-invalid={Boolean(fieldErrors.fullName)} />
                  {fieldErrors.fullName && <small role="alert">{fieldErrors.fullName}</small>}
                </label>
                <label className="guest-checkout-field">
                  <span>Mobile number <b aria-hidden="true">*</b></span>
                  <input autoComplete="tel-national" inputMode="tel" maxLength={15} name="mobileNumber" type="tel" value={guest.mobileNumber} onChange={updateGuestField} aria-invalid={Boolean(fieldErrors.mobileNumber)} />
                  {fieldErrors.mobileNumber && <small role="alert">{fieldErrors.mobileNumber}</small>}
                </label>
                <label className="guest-checkout-field">
                  <span>Email <small>(optional)</small></span>
                  <input autoComplete="email" name="email" type="email" value={guest.email} onChange={updateGuestField} aria-invalid={Boolean(fieldErrors.email)} />
                  {fieldErrors.email && <small role="alert">{fieldErrors.email}</small>}
                </label>
                <label className="guest-checkout-field guest-checkout-field-full">
                  <span>House name / address <b aria-hidden="true">*</b></span>
                  <textarea autoComplete="street-address" name="address" rows="3" value={guest.address} onChange={updateGuestField} aria-invalid={Boolean(fieldErrors.address)} />
                  {fieldErrors.address && <small role="alert">{fieldErrors.address}</small>}
                </label>
                {[
                  ['locality', 'Locality'],
                  ['city', 'City'],
                  ['district', 'District'],
                  ['state', 'State'],
                  ['pinCode', 'PIN code'],
                ].map(([name, label]) => (
                  <label className="guest-checkout-field" key={name}>
                    <span>{label} <b aria-hidden="true">*</b></span>
                    <input autoComplete={name === 'pinCode' ? 'postal-code' : undefined} inputMode={name === 'pinCode' ? 'numeric' : undefined} maxLength={name === 'pinCode' ? 6 : undefined} name={name} value={guest[name]} onChange={updateGuestField} aria-invalid={Boolean(fieldErrors[name])} />
                    {fieldErrors[name] && <small role="alert">{fieldErrors[name]}</small>}
                  </label>
                ))}
              </fieldset>
              {status && <p className="guest-checkout-status" role="status">{status}</p>}
              {error && <p className="guest-checkout-error" role="alert">{error}</p>}
              <button className="guest-checkout-primary" type="submit" disabled={busy || couponBusy}>
                {busy ? 'Preparing your order…' : hasPendingOrderAttempt ? 'Recover existing order' : 'Continue to order confirmation'}
              </button>
              <p className="guest-checkout-privacy-note">Your checkout authorization is held in page memory only and is not saved in browser storage.</p>
            </form>
            <section className="guest-checkout-card guest-checkout-payment">
              <div className="guest-checkout-card-heading">
                <span><ShieldCheck size={18} aria-hidden="true" /></span>
                <div><h2>Online payment only</h2><p>Razorpay securely processes your payment. Cash on Delivery is not available.</p></div>
              </div>
              <div className="guest-checkout-payment-status"><LockKeyhole size={20} aria-hidden="true" /><span>Payment status is verified by the server before order confirmation.</span></div>
            </section>
          </div>
          <div className="guest-checkout-summary-column">
            <CheckoutOrderSummary
              items={items}
              total={estimatedTotal}
              appliedCoupon={currentAppliedCoupon}
              couponInput={couponInput}
              couponBusy={couponBusy}
              couponError={couponError}
              couponMessage={couponMessage}
              onCouponChange={changeCouponInput}
              onApplyCoupon={applyCoupon}
              onRemoveCoupon={removeCoupon}
              orderBusy={busy || hasPendingOrderAttempt}
            />
            <Link className="guest-checkout-back-link" to={isBuyNow ? `/product/${items[0]?.id || ''}` : '/cart'}>
              {isBuyNow ? 'Back to product' : 'Back to shopping bag'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
