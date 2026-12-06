import { CouponError } from '../services/couponService.js';
import { previewCheckoutCoupon } from '../services/couponPreviewService.js';
import { OrderError } from '../services/orderService.js';

export async function validateCheckoutCoupon(request, response) {
  response.set('Cache-Control', 'no-store, private');
  try {
    const preview = await previewCheckoutCoupon(request.body);
    return response.status(200).json({ success: true, ...preview });
  } catch (error) {
    if (error instanceof CouponError || error instanceof OrderError) {
      const message = error.code === 'CHECKOUT_CONFIGURATION_ERROR'
        ? 'Checkout pricing is temporarily unavailable.'
        : error.message;
      return response.status(error.statusCode).json({
        success: false,
        valid: false,
        error: { code: error.code, message },
      });
    }
    return response.status(500).json({
      success: false,
      valid: false,
      error: { code: 'INTERNAL_ERROR', message: 'Coupon validation could not be completed.' },
    });
  }
}
