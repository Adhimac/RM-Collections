import { API_BASE_URL } from './api';

export class CheckoutApiError extends Error {
  constructor(message, status = 0, code = 'CHECKOUT_ERROR') {
    super(message);
    this.name = 'CheckoutApiError';
    this.status = status;
    this.code = code;
  }
}

async function postJson(path, body) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not connect to checkout. Check your connection and try again.');
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Checkout returned an unreadable response. Please retry.');
  }
  if (!response.ok || payload?.success === false) {
    throw new CheckoutApiError(
      payload?.error?.message || 'Checkout could not be completed.',
      response.status,
      payload?.error?.code
    );
  }
  return payload;
}

export const authorizeGuestCheckout = (guest) => postJson('/checkout/authorize', guest);
export const validateGuestCoupon = (checkoutAuthorization, code, items) =>
  postJson('/checkout/coupons/validate', { checkoutAuthorization, code, items });
export const createGuestOrder = (checkoutAuthorization, items, couponCode) =>
  postJson('/orders', { checkoutAuthorization, items, ...(couponCode ? { couponCode } : {}) });
export async function getGuestOrderStatus(orderNumber, orderAccessToken) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderNumber)}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(orderAccessToken ? { 'X-Order-Access-Token': orderAccessToken } : {}),
      },
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new Error('Could not check payment status. Check your connection and try again.');
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Payment status could not be read. Please check again.');
  }
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.error?.message || 'Payment status could not be checked.');
  }
  return payload;
}
export const createRazorpayPayment = (orderNumber) => postJson('/payments/create', { orderNumber });
export const verifyRazorpayPayment = (payment) => postJson('/payments/verify', payment);

let razorpayScriptPromise;
export function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Razorpay checkout did not load.')));
      script.onerror = () => reject(new Error('Could not load Razorpay checkout. Check your connection and retry.'));
      document.head.appendChild(script);
    }).catch((error) => {
      razorpayScriptPromise = null;
      throw error;
    });
  }
  return razorpayScriptPromise;
}
