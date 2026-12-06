import { Router } from 'express';
import {
  getCustomerById,
  listCustomerOrders,
  listCustomers,
} from '../controllers/adminCustomerController.js';

const router = Router();
router.get('/', listCustomers);
router.get('/:id/orders', listCustomerOrders);
router.get('/:id', getCustomerById);
export default router;
