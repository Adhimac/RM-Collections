import { Router } from 'express';
import {
  cleanupImageAsset,
  uploadCategoryImage,
  uploadProductGallery,
  uploadProductMainImage,
} from '../controllers/adminImageUploadController.js';
import {
  ensureProductImageCapacity,
  uploadMultipleImages,
  uploadSingleImage,
} from '../middleware/imageUpload.js';

const router = Router();

router.delete('/assets', cleanupImageAsset);
router.post('/categories/image', uploadSingleImage('image'), uploadCategoryImage);
router.post('/products/main-image', uploadSingleImage('image'), uploadProductMainImage);
router.post(
  '/products/gallery-images',
  uploadMultipleImages('images'),
  ensureProductImageCapacity,
  uploadProductGallery
);

export default router;
