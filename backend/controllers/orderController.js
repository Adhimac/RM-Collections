import { OrderError, createPendingOrder, getAuthorizedOrder } from '../services/orderService.js';
import { CouponError } from '../services/couponService.js';
import {
  clearOrderAccessCookie,
  readOrderAccessCookie,
  setOrderAccessCookies,
} from '../utils/orderAccessCookie.js';

function respondError(response, error) {
  if (error instanceof OrderError)
    return response
      .status(error.statusCode)
      .json({ success: false, error: { code: error.code, message: error.message } });
  if (error instanceof CouponError)
    return response
      .status(error.statusCode)
      .json({ success: false, error: { code: error.code, message: error.message } });
  if (error?.code === 11000)
    return response
      .status(409)
      .json({
        success: false,
        error: {
          code: 'ORDER_CONFLICT',
          message: 'This checkout authorization has already created an order.',
        },
      });
  if (error?.hasErrorLabel?.('TransientTransactionError') || error?.code === 20) {
    return response
      .status(503)
      .json({
        success: false,
        error: {
          code: 'TRANSACTIONS_REQUIRED',
          message: 'Order checkout requires MongoDB replica-set transaction support.',
        },
      });
  }
  return response
    .status(500)
    .json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    });
}

export async function createOrder(request, response) {
  try {
    const { order, replayed } = await createPendingOrder(request.body);
    response.set('Cache-Control', 'no-store, private');
    setOrderAccessCookies(
      response,
      order.orderNumber,
      request.body.checkoutAuthorization,
      order.accessExpiresAt
    );
    return response.status(replayed ? 200 : 201).json({ success: true, order });
  } catch (error) {
    return respondError(response, error);
  }
}

export async function getOrder(request, response) {
  response.set('Cache-Control', 'no-store, private');
  try {
    const order = await getAuthorizedOrder(
      request.params.orderNumber,
      request.get('x-order-access-token') ||
        readOrderAccessCookie(request, request.params.orderNumber, 'order')
    );
    if (['confirmed', 'refund_pending', 'failed', 'non_payable'].includes(order.paymentOutcome))
      clearOrderAccessCookie(response, order.orderNumber, 'payment');
    return response.status(200).json({ success: true, order });
  } catch (error) {
    return respondError(response, error);
  }
}
