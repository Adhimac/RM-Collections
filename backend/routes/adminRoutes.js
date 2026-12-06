import { Router } from 'express';
import { adminLogin } from '../controllers/adminController.js';
import adminAuth from '../middleware/adminAuth.js';
import adminCategoryRoutes from './adminCategoryRoutes.js';
import adminProductRoutes from './adminProductRoutes.js';
import adminOrderRoutes from './adminOrderRoutes.js';
import adminImageUploadRoutes from './adminImageUploadRoutes.js';
import adminCustomerRoutes from './adminCustomerRoutes.js';
import adminCouponRoutes from './adminCouponRoutes.js';

const router = Router();

router.post('/login', adminLogin);
router.use(adminAuth);
router.use('/uploads', adminImageUploadRoutes);
router.use('/products', adminProductRoutes);
router.use('/categories', adminCategoryRoutes);
router.use('/orders', adminOrderRoutes);
router.use('/customers', adminCustomerRoutes);
router.use('/coupons', adminCouponRoutes);

export default router;
