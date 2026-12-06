import { AdminCustomerError, getAdminCustomer, listAdminCustomerOrders, listAdminCustomers } from '../services/adminCustomerService.js';

function handle(response, error) {
  if (error instanceof AdminCustomerError)
    return response.status(error.statusCode).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  return response.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
}

export async function listCustomers(request, response) {
  try {
    return response.status(200).json({
      success: true,
      ...(await listAdminCustomers(request.query)),
    });
  } catch (error) {
    return handle(response, error);
  }
}

export async function getCustomerById(request, response) {
  try {
    return response.status(200).json({
      success: true,
      customer: await getAdminCustomer(request.params.id),
    });
  } catch (error) {
    return handle(response, error);
  }
}

export async function listCustomerOrders(request, response) {
  try {
    return response.status(200).json({
      success: true,
      ...(await listAdminCustomerOrders(request.params.id, request.query)),
    });
  } catch (error) {
    return handle(response, error);
  }
}
