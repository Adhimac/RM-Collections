import { GuestCheckoutError, authorizeGuestCheckout } from '../services/guestCheckoutService.js';

export async function authorizeCheckout(request, response) {
  try {
    const authorization = await authorizeGuestCheckout(request.body);
    response.set('Cache-Control', 'no-store, private');
    return response.status(201).json({ success: true, ...authorization });
  } catch (error) {
    if (error instanceof GuestCheckoutError) {
      return response.status(error.statusCode).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    return response.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Guest checkout could not be prepared.' },
    });
  }
}
