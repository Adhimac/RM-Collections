import { Router } from 'express';
import { getOrderById, listOrders, patchOrderStatus } from '../controllers/adminOrderController.js';

const router = Router();
router.get('/', listOrders);
router.get('/:id', getOrderById);
router.patch('/:id/status', patchOrderStatus);
export default router;
