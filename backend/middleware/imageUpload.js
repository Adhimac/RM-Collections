import multer from 'multer';
import Product from '../models/Product.js';

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
export const MAX_PRODUCT_IMAGES = 20;

const mimeBySignature = (buffer) => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return 'image/jpeg';
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp';
  if (
    buffer.length >= 6 &&
    ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))
  )
    return 'image/gif';
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 4, 8) === 'ftyp' &&
    /^(avif|avis)$/.test(buffer.toString('ascii', 8, 12))
  )
    return 'image/avif';
  return null;
};

const allowedMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE, files: MAX_PRODUCT_IMAGES, fields: 2, parts: 22 },
  fileFilter(_request, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      const error = new Error('Use a JPEG, PNG, WEBP, GIF, or AVIF image.');
      error.code = 'INVALID_IMAGE_TYPE';
      callback(error);
      return;
    }
    callback(null, true);
  },
});

export const uploadSingleImage = (fieldName) => (request, response, next) => {
  upload.single(fieldName)(request, response, (error) => {
    if (error) return sendUploadError(response, error);
    if (!request.file) {
      return response.status(400).json({
        success: false,
        error: { code: 'IMAGE_REQUIRED', message: 'Select an image to upload.' },
      });
    }
    const actualMime = mimeBySignature(request.file.buffer);
    if (!actualMime || actualMime !== request.file.mimetype) {
      return response.status(400).json({
        success: false,
        error: { code: 'INVALID_IMAGE_CONTENT', message: 'The file content is not a supported image.' },
      });
    }
    request.file.detectedMimeType = actualMime;
    return next();
  });
};

export const uploadMultipleImages = (fieldName) => (request, response, next) => {
  upload.array(fieldName, MAX_PRODUCT_IMAGES)(request, response, (error) => {
    if (error) return sendUploadError(response, error);
    if (!request.files?.length) {
      return response.status(400).json({
        success: false,
        error: { code: 'IMAGES_REQUIRED', message: 'Select at least one image to upload.' },
      });
    }
    for (const file of request.files) {
      const actualMime = mimeBySignature(file.buffer);
      if (!actualMime || actualMime !== file.mimetype) {
        return response.status(400).json({
          success: false,
          error: { code: 'INVALID_IMAGE_CONTENT', message: 'A file is not a supported image.' },
        });
      }
      file.detectedMimeType = actualMime;
    }
    return next();
  });
};

export function ensureProductImageCapacity(request, response, next) {
  const productId = request.body?.productId;
  const currentImageCountValue = request.body?.currentImageCount;
  const currentImageCount =
    currentImageCountValue === undefined ? null : Number(currentImageCountValue);
  if (
    currentImageCount !== null &&
    (!Number.isInteger(currentImageCount) || currentImageCount < 0 || currentImageCount > MAX_PRODUCT_IMAGES)
  ) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_IMAGE_COUNT', message: 'Current product image count is invalid.' },
    });
  }
  if (!productId) {
    if (currentImageCount !== null && request.files.length + currentImageCount > MAX_PRODUCT_IMAGES) {
      return response.status(400).json({
        success: false,
        error: { code: 'PRODUCT_IMAGE_LIMIT', message: 'A product can have at most 20 images.' },
      });
    }
    return next();
  }
  if (!/^[a-f\d]{24}$/i.test(productId)) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_PRODUCT_ID', message: 'Product ID is invalid.' },
    });
  }
  return Product.findById(productId)
    .select('images')
    .then((product) => {
      if (!product) {
        return response.status(404).json({
          success: false,
          error: { code: 'PRODUCT_NOT_FOUND', message: 'Product was not found.' },
        });
      }
      const baselineCount = currentImageCount ?? product.images.length;
      if (request.files.length + baselineCount > MAX_PRODUCT_IMAGES) {
        return response.status(400).json({
          success: false,
          error: { code: 'PRODUCT_IMAGE_LIMIT', message: 'A product can have at most 20 images.' },
        });
      }
      return next();
    })
    .catch(() =>
      response.status(500).json({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'The image upload could not be processed.' },
      })
    );
}

function sendUploadError(response, error) {
  const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
  const tooMany =
    error instanceof multer.MulterError &&
    ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code);
  const code = tooLarge
    ? 'IMAGE_TOO_LARGE'
    : tooMany
      ? 'TOO_MANY_IMAGES'
      : error.code || 'INVALID_UPLOAD';
  const message = tooLarge
    ? 'Each image must be 5 MB or smaller.'
    : tooMany
      ? 'A product can have at most 20 images.'
      : error.code === 'INVALID_IMAGE_TYPE'
        ? error.message
        : 'The image upload could not be processed.';
  return response.status(400).json({ success: false, error: { code, message } });
}
