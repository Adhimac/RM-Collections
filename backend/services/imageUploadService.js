import { getCloudinary } from '../config/cloudinary.js';

function uploadBuffer(file, folder) {
  const cloudinary = getCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image', type: 'upload' },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url || !result.public_id) {
          return reject(new Error('Cloudinary returned an incomplete upload result.'));
        }
        return resolve({ secure_url: result.secure_url, public_id: result.public_id });
      }
    );
    stream.end(file.buffer);
  });
}

async function destroyUploadedAssets(assets) {
  if (!assets.length) return;
  const cloudinary = getCloudinary();
  await Promise.allSettled(
    assets.map(({ public_id }) => cloudinary.uploader.destroy(public_id, { resource_type: 'image' }))
  );
}

export async function uploadCategoryImage(file) {
  return uploadBuffer(file, 'rose-mariya/categories');
}

export async function uploadProductMainImage(file) {
  return uploadBuffer(file, 'rose-mariya/products/main');
}

export async function uploadProductGalleryImages(files) {
  const uploaded = [];
  try {
    // Sequential uploads make rollback reliable if any member of the batch fails.
    for (const file of files) uploaded.push(await uploadBuffer(file, 'rose-mariya/products/gallery'));
    return uploaded;
  } catch {
    await destroyUploadedAssets(uploaded);
    const error = new Error('One or more gallery images could not be uploaded.');
    error.code = 'CLOUDINARY_UPLOAD_FAILED';
    throw error;
  }
}
