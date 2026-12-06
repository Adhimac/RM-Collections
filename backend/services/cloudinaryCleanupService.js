import Category from '../models/Category.js';
import Product from '../models/Product.js';
import { getCloudinary } from '../config/cloudinary.js';

function publicIdFromManagedUrl(value) {
  if (typeof value !== 'string' || !process.env.CLOUDINARY_CLOUD_NAME) return null;
  let pathname;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return null;
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  const prefix = `/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/v`;
  if (!pathname.startsWith(prefix)) return null;
  const afterUpload = pathname.slice(prefix.length);
  const versionSeparator = afterUpload.indexOf('/');
  if (versionSeparator < 1 || !/^\d+$/.test(afterUpload.slice(0, versionSeparator))) return null;
  const pathWithExtension = afterUpload.slice(versionSeparator + 1);
  if (!pathWithExtension.startsWith('rose-mariya/')) return null;
  const publicId = pathWithExtension.replace(/\.(?:jpe?g|png|webp|gif|avif)$/i, '');
  return publicId === pathWithExtension ? null : publicId;
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function isReferenced(publicId) {
  const publicIdPattern = new RegExp(escapeRegex(publicId));
  const [productReference, categoryReference] = await Promise.all([
    Product.exists({ images: { $elemMatch: { url: publicIdPattern } } }),
    Category.exists({ image: publicIdPattern }),
  ]);
  return Boolean(productReference || categoryReference);
}

export async function cleanupUnreferencedCloudinaryUrl(value) {
  const publicId = publicIdFromManagedUrl(value);
  if (!publicId) return false;
  try {
    const cloudinary = getCloudinary();
    if (await isReferenced(publicId)) return false;
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    return result?.result === 'ok' || result?.result === 'not found';
  } catch {
    // Catalog saves must succeed even if best-effort asset cleanup is unavailable.
    return false;
  }
}

export async function cleanupUnreferencedCloudinaryUrls(urls) {
  await Promise.all([...new Set(urls)].map(cleanupUnreferencedCloudinaryUrl));
}
