import { Router } from 'express';
import { createCoupon, getCoupon, listCoupons, setCouponStatus, updateCoupon } from '../controllers/adminCouponController.js';
const router = Router();
router.get('/', listCoupons);
router.post('/', createCoupon);
router.get('/:id', getCoupon);
router.patch('/:id/status', setCouponStatus);
router.patch('/:id', updateCoupon);
export default router;
