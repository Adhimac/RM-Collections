import { Router } from 'express';
import { createPayment, razorpayWebhook, verifyPayment } from '../controllers/paymentController.js';
import {
  paymentCreationRateLimit,
  paymentVerificationRateLimit,
} from '../middleware/rateLimit.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';

const router = Router();
router.post('/create', requireTrustedOrigin, paymentCreationRateLimit, createPayment);
router.post('/verify', requireTrustedOrigin, paymentVerificationRateLimit, verifyPayment);
router.post('/webhook', razorpayWebhook);
export default router;
