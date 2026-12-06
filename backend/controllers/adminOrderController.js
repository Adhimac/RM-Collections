import {
  PaymentError,
  getAdminOrder,
  listAdminOrders,
  updateAdminOrderStatus,
} from '../services/paymentService.js';

function handle(response, error) {
  if (error instanceof PaymentError)
    return response
      .status(error.statusCode)
      .json({ success: false, error: { code: error.code, message: error.message } });
  if (error?.name === 'CastError')
    return response
      .status(400)
      .json({
        success: false,
        error: { code: 'INVALID_ORDER_ID', message: 'Order ID is invalid.' },
      });
  return response
    .status(500)
    .json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    });
}

export async function listOrders(request, response) {
  try {
    return response.status(200).json({ success: true, ...(await listAdminOrders(request.query)) });
  } catch (error) {
    return handle(response, error);
  }
}

export async function getOrderById(request, response) {
  try {
    return response
      .status(200)
      .json({ success: true, order: await getAdminOrder(request.params.id) });
  } catch (error) {
    return handle(response, error);
  }
}

export async function patchOrderStatus(request, response) {
  if (
    !request.body ||
    typeof request.body !== 'object' ||
    Array.isArray(request.body) ||
    Object.keys(request.body).length !== 1 ||
    typeof request.body.status !== 'string'
  )
    return response
      .status(400)
      .json({
        success: false,
        error: { code: 'INVALID_REQUEST', message: 'Only a status field is accepted.' },
      });
  try {
    return response
      .status(200)
      .json({
        success: true,
        order: await updateAdminOrderStatus(request.params.id, request.body.status),
      });
  } catch (error) {
    return handle(response, error);
  }
}
