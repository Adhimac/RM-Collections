import { Router } from 'express';
import {
  createCategory,
  deleteCategory,
  listCategories,
  patchCategoryStatus,
  updateCategory,
} from '../controllers/adminCategoryController.js';

const router = Router();

router.post('/', createCategory);
router.get('/', listCategories);
router.put('/:id', updateCategory);
router.delete('/:id', deleteCategory);
router.patch('/:id/status', patchCategoryStatus);

export default router;
