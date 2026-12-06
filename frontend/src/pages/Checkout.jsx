import { useRef, useState } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useCart from '../hooks/useCart';
import { authorizeGuestCheckout, createGuestOrder } from '../services/checkoutApi';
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

function CheckoutOrderSummary({ items, total }) {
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
      <div className="guest-checkout-summary-total">
        <span>Estimated total</span>
        <strong>{formatPrice(total)}</strong>
      </div>
      <p className="guest-checkout-shipping-note">
        Final shipping and tax are calculated by the server before payment.
      </p>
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
  const [guest, setGuest] = useState(emptyGuestDetails);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);
  const [hasPendingOrderAttempt, setHasPendingOrderAttempt] = useState(false);
  const submissionGate = useRef(null);
  const pendingOrderAttempt = useRef(null);
  if (submissionGate.current == null) submissionGate.current = createSingleFlightGate();

  function updateGuestField(event) {
    const { name, value } = event.target;
    setGuest((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: '' }));
    setError('');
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
    if (!pendingOrderAttempt.current && !validateGuest()) {
      submissionGate.current.release();
      return;
    }
    setBusy(true);
    setStatus(pendingOrderAttempt.current ? 'Recovering your existing order...' : 'Securing your guest checkout...');
    try {
      if (!pendingOrderAttempt.current) {
        const guestDetails = {
          fullName: guest.fullName.trim(),
          mobileNumber: guest.mobileNumber.trim(),
          ...(guest.email.trim() ? { email: guest.email.trim() } : {}),
          deliveryAddress: {
            address: guest.address.trim(),
            locality: guest.locality.trim(),
            city: guest.city.trim(),
            district: guest.district.trim(),
            state: guest.state.trim(),
            pinCode: guest.pinCode.trim(),
          },
        };
        const auth = await authorizeGuestCheckout(guestDetails);
        pendingOrderAttempt.current = {
          checkoutAuthorization: auth.checkoutAuthorization,
          items: toOrderItems(items),
        };
        setHasPendingOrderAttempt(true);
      }
      setStatus('Validating stock and creating your order...');
      const attempt = pendingOrderAttempt.current;
      const result = await createGuestOrder(attempt.checkoutAuthorization, attempt.items);
      pendingOrderAttempt.current = null;
      setHasPendingOrderAttempt(false);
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
              <div className="guest-checkout-fields">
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
              </div>
              {status && <p className="guest-checkout-status" role="status">{status}</p>}
              {error && <p className="guest-checkout-error" role="alert">{error}</p>}
              <button className="guest-checkout-primary" type="submit" disabled={busy}>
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
            <CheckoutOrderSummary items={items} total={estimatedTotal} />
            <Link className="guest-checkout-back-link" to={isBuyNow ? `/product/${items[0]?.id || ''}` : '/cart'}>
              {isBuyNow ? 'Back to product' : 'Back to shopping bag'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
