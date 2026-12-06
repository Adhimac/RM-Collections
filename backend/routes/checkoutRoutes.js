import { Router } from 'express';
import { authorizeCheckout } from '../controllers/checkoutController.js';
import { validateCheckoutCoupon } from '../controllers/checkoutCouponController.js';
import { couponValidationRateLimit, guestAuthorizationRateLimit } from '../middleware/rateLimit.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';

const router = Router();
router.post('/authorize', requireTrustedOrigin, guestAuthorizationRateLimit, authorizeCheckout);
router.post('/coupons/validate', requireTrustedOrigin, couponValidationRateLimit, validateCheckoutCoupon);
export default router;
