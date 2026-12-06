import { Router } from 'express';
import {
  getCategories,
  getProduct,
  getProductByProductSlug,
  getProducts,
} from '../controllers/productController.js';

const router = Router();

router.get('/products', getProducts);
router.get('/products/slug/:slug', getProductByProductSlug);
router.get('/products/:id', getProduct);
router.get('/categories', getCategories);

export default router;
