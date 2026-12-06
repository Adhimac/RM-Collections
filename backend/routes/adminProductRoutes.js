import { Router } from 'express';
import {
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  patchProductStatus,
  updateProduct,
} from '../controllers/adminProductController.js';

const router = Router();

router.post('/', createProduct);
router.get('/', listProducts);
router.get('/:id', getProduct);
router.put('/:id', updateProduct);
router.delete('/:id', deleteProduct);
router.patch('/:id/status', patchProductStatus);

export default router;
