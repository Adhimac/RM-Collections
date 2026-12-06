import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, LockKeyhole, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import useCart from '../hooks/useCart';
import {
  createRazorpayPayment,
  getGuestOrderStatus,
  loadRazorpayCheckout,
  verifyRazorpayPayment,
} from '../services/checkoutApi';
import { getPaymentStatusPresentation, shouldClearCartForOrder } from '../services/paymentStatus';
import './OrderConfirmation.css';

const formatPrice = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);

const readableStatus = (value = '') =>
  value.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase());

export default function OrderConfirmation() {
  const { orderNumber = '' } = useParams();
  const location = useLocation();
  const { clear: clearCart } = useCart();
  const clearCartRef = useRef(clearCart);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const statusRequest = useRef(null);
  const paymentStartLock = useRef(false);
  const isBuyNow = (() => {
    try {
      return (
        location.state?.buyNow === true ||
        window.sessionStorage.getItem(`rose-order-mode:${orderNumber}`) === 'buy-now'
      );
    } catch {
      return location.state?.buyNow === true;
    }
  })();

  useEffect(() => {
    clearCartRef.current = clearCart;
  }, [clearCart]);

  const refreshOrderStatus = useCallback(async () => {
    if (statusRequest.current) return statusRequest.current;
    setBusy(true);
    setError('');
    const request = (async () => {
      try {
        const result = await getGuestOrderStatus(orderNumber);
        if (!result.order) throw new Error('The order status response was incomplete.');
        setOrder(result.order);
        setNotice('Order status updated from the server.');
        if (shouldClearCartForOrder(result.order, isBuyNow)) clearCartRef.current();
        return result.order;
      } catch (statusError) {
        setError(statusError.message || 'Order details could not be retrieved.');
        setNotice('Refresh or try checking the order status again.');
        return null;
      } finally {
        setLoading(false);
        setBusy(false);
        statusRequest.current = null;
      }
    })();
    statusRequest.current = request;
    return request;
  }, [isBuyNow, orderNumber]);

  useEffect(() => {
    void refreshOrderStatus();
  }, [refreshOrderStatus]);

  async function startPayment() {
    if (paymentStartLock.current) return;
    paymentStartLock.current = true;
    setBusy(true);
    setError('');
    setNotice('Preparing secure Razorpay checkout…');
    let verificationStarted = false;
    try {
      const [{ payment }, Razorpay] = await Promise.all([
        createRazorpayPayment(orderNumber),
        loadRazorpayCheckout(),
      ]);
      const checkout = new Razorpay({
        key: payment.keyId,
        amount: payment.amount,
        currency: payment.currency,
        name: 'Rose Mariya Collections',
        description: `Order ${orderNumber}`,
        order_id: payment.providerOrderId,
        prefill: {
          name: order.customer.name,
          contact: order.customer.mobileNumber,
          ...(order.customer.email ? { email: order.customer.email } : {}),
        },
        notes: { orderNumber },
        theme: { color: '#f00010' },
        modal: {
          ondismiss: () => {
            if (!verificationStarted) void refreshOrderStatus();
          },
        },
        handler: async (paymentResult) => {
          verificationStarted = true;
          setBusy(true);
          setNotice('Verifying payment with the server…');
          try {
            await verifyRazorpayPayment({
              orderNumber,
              razorpay_order_id: paymentResult.razorpay_order_id,
              razorpay_payment_id: paymentResult.razorpay_payment_id,
              razorpay_signature: paymentResult.razorpay_signature,
            });
            await refreshOrderStatus();
          } catch (verificationError) {
            setError(verificationError.message);
            setNotice('Payment is not confirmed yet. Checking the order status with the server.');
            await refreshOrderStatus();
          } finally {
            setBusy(false);
          }
        },
      });
      checkout.on('payment.failed', () => {
        setNotice('Checking the server for the final payment status…');
        void refreshOrderStatus();
      });
      checkout.open();
      setBusy(false);
      setNotice('Complete payment in the secure Razorpay window.');
    } catch (paymentError) {
      setError(paymentError.message || 'Payment could not be started.');
      setNotice('Your order status is unchanged. Check it again before continuing.');
      setBusy(false);
    } finally {
      paymentStartLock.current = false;
    }
  }

  if (loading) {
    return (
      <main className="order-confirmation-page section">
        <div className="container order-confirmation-narrow" role="status">Retrieving your order securely…</div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="order-confirmation-page section">
        <div className="container order-confirmation-narrow order-confirmation-card">
          <ShieldAlert size={30} aria-hidden="true" />
          <h1>Order details unavailable</h1>
          <p>{error || 'This order could not be retrieved with the current browser authorization.'}</p>
          <p>Order number alone does not provide access to order details. Open this page in the browser used to place the order, while its secure recovery authorization is active.</p>
          <button type="button" className="guest-checkout-secondary" disabled={busy} onClick={() => void refreshOrderStatus()}>
            {busy ? 'Checking…' : 'Try again'}
          </button>
          <Link className="order-confirmation-link" to="/shop">Continue shopping</Link>
        </div>
      </main>
    );
  }

  const presentation = getPaymentStatusPresentation(order);
  const confirmed = order.paymentOutcome === 'confirmed';

  return (
    <main className="order-confirmation-page section">
      <div className="container order-confirmation-container">
        <header className={`order-confirmation-banner ${confirmed ? 'is-confirmed' : ''}`}>
          <span className="order-confirmation-icon" aria-hidden="true">
            {confirmed ? <CheckCircle2 size={28} /> : order.paymentOutcome === 'pending' ? <Clock3 size={28} /> : <ShieldAlert size={28} />}
          </span>
          <div>
            <span className="eyebrow">Rose Mariya Collections</span>
            <h1>{presentation.title}</h1>
            <p>{presentation.message}</p>
          </div>
        </header>

        <div className="order-confirmation-grid">
          <section className="order-confirmation-card">
            <div className="order-confirmation-card-heading">
              <div><span className="eyebrow">Order reference</span><h2>{order.orderNumber}</h2></div>
              <button type="button" className="order-confirmation-refresh" disabled={busy} onClick={() => void refreshOrderStatus()}>
                <RefreshCw size={16} aria-hidden="true" /> {busy ? 'Checking…' : 'Check status'}
              </button>
            </div>
            {(notice || error) && <p className={error ? 'order-confirmation-error' : 'order-confirmation-notice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
            <div className="order-confirmation-statuses">
              <div><span>Payment</span><strong>{readableStatus(order.paymentStatus)}</strong></div>
              <div><span>Order</span><strong>{readableStatus(order.status)}</strong></div>
            </div>

            <h2 className="order-confirmation-section-title">Items</h2>
            <ul className="order-confirmation-items">
              {order.items.map((item, index) => (
                <li key={`${item.productId}-${index}`}>
                  {item.image ? <img src={item.image} alt="" /> : <span className="order-confirmation-image-placeholder">RM</span>}
                  <div className="order-confirmation-item-copy">
                    <strong>{item.name}</strong>
                    <span>Qty {item.quantity}{item.size ? ` · ${item.size}` : ''}{item.colour ? ` · ${item.colour}` : ''}</span>
                  </div>
                  <strong>{formatPrice(item.unitPrice * item.quantity)}</strong>
                </li>
              ))}
            </ul>
            <div className="order-confirmation-totals" aria-label="Order totals">
              <div><span>Merchandise subtotal</span><strong>{formatPrice(order.subtotal)}</strong></div>
              {order.coupon?.code && <div className="order-confirmation-coupon-discount"><span>Coupon discount <small>{order.coupon.code}</small></span><strong>−{formatPrice(order.discountAmount)}</strong></div>}
              <div><span>Shipping charge</span><strong>{formatPrice(order.shippingCharge)}</strong></div>
              <div><span>Tax</span><strong>{formatPrice(order.taxAmount)}</strong></div>
              <div className="order-confirmation-total"><span>Final payable amount</span><strong>{formatPrice(order.payableAmount)}</strong></div>
            </div>
          </section>

          <aside className="order-confirmation-card order-confirmation-delivery">
            <h2>Delivery details</h2>
            <p className="order-confirmation-customer">{order.customer.name}</p>
            <p>{order.customer.mobileNumber}{order.customer.email ? ` · ${order.customer.email}` : ''}</p>
            <address>
              {order.deliveryAddress.houseNameOrAddress}<br />
              {order.deliveryAddress.locality}<br />
              {order.deliveryAddress.city}, {order.deliveryAddress.district}<br />
              {order.deliveryAddress.state} {order.deliveryAddress.pinCode}<br />
              India
            </address>
            {order.canPay && order.paymentOutcome === 'awaiting_payment' && (
              <button className="guest-checkout-primary" type="button" disabled={busy} onClick={() => void startPayment()}>
                {busy ? 'Preparing payment…' : 'Pay securely with Razorpay'}
              </button>
            )}
            {order.paymentOutcome === 'pending' && <p className="order-confirmation-next-step">Payment is being checked. Use “Check status” before taking another action.</p>}
            {order.paymentOutcome === 'refund_pending' && <p className="order-confirmation-next-step">Please contact the store about refund handling. No automatic refund has been initiated.</p>}
            {order.paymentOutcome === 'failed' && <p className="order-confirmation-next-step">This order cannot be paid again. You can start a new checkout from your bag.</p>}
            {order.paymentOutcome === 'non_payable' && <p className="order-confirmation-next-step">This order is no longer payable. Start a new checkout if you still want these items.</p>}
            <div className="order-confirmation-security"><LockKeyhole size={17} aria-hidden="true" /><span>Order details are retrieved with a short-lived, HttpOnly browser authorization.</span></div>
          </aside>
        </div>
        <div className="order-confirmation-footer-links">
          <Link to="/shop">Continue shopping</Link>
          {(order.paymentOutcome === 'failed' || order.paymentOutcome === 'non_payable') && <Link to="/cart">Return to your bag</Link>}
        </div>
      </div>
    </main>
  );
}
