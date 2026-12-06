import { Router } from 'express';
import { authorizeCheckout } from '../controllers/checkoutController.js';
import { guestAuthorizationRateLimit } from '../middleware/rateLimit.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';

const router = Router();
router.post('/authorize', requireTrustedOrigin, guestAuthorizationRateLimit, authorizeCheckout);
export default router;
