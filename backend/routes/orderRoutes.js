import { Router } from 'express';
import { createOrder, getOrder } from '../controllers/orderController.js';
import { orderCreationRateLimit } from '../middleware/rateLimit.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';

const router = Router();
router.post('/', requireTrustedOrigin, orderCreationRateLimit, createOrder);
router.get('/:orderNumber', getOrder);
export default router;
