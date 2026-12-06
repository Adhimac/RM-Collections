import {
  uploadCategoryImage as uploadCategory,
  uploadProductGalleryImages,
  uploadProductMainImage as uploadMain,
} from '../services/imageUploadService.js';
import { cleanupUnreferencedCloudinaryUrl } from '../services/cloudinaryCleanupService.js';

const serialize = ({ secure_url, public_id }) => ({ secure_url, public_id });

export async function uploadCategoryImage(request, response) {
  try {
    const image = await uploadCategory(request.file);
    return response.status(201).json({ success: true, image: serialize(image) });
  } catch (error) {
    return sendImageUploadError(response, error);
  }
}

export async function uploadProductMainImage(request, response) {
  try {
    const image = await uploadMain(request.file);
    return response.status(201).json({ success: true, image: serialize(image) });
  } catch (error) {
    return sendImageUploadError(response, error);
  }
}

export async function uploadProductGallery(request, response) {
  try {
    const images = await uploadProductGalleryImages(request.files);
    return response.status(201).json({ success: true, images: images.map(serialize) });
  } catch (error) {
    return sendImageUploadError(response, error);
  }
}

export async function cleanupImageAsset(request, response) {
  const body = request.body;
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    typeof body.url !== 'string' ||
    body.url.length > 2048
  ) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'A valid image URL is required.' },
    });
  }
  const deleted = await cleanupUnreferencedCloudinaryUrl(body.url);
  return response.status(200).json({ success: true, deleted });
}

function sendImageUploadError(response, error) {
  if (error.code === 'CLOUDINARY_NOT_CONFIGURED') {
    return response.status(503).json({
      success: false,
      error: { code: error.code, message: 'Image uploads are not configured on the server.' },
    });
  }
  if (error.code === 'CLOUDINARY_UPLOAD_FAILED') {
    return response.status(502).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  return response.status(502).json({
    success: false,
    error: { code: 'IMAGE_UPLOAD_FAILED', message: 'The image could not be uploaded.' },
  });
}
