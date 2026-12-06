# Cloudinary image uploads

The admin image upload endpoints use the official Cloudinary Node.js SDK. Set these values in the private, untracked `backend/.env` file:

```dotenv
CLOUDINARY_CLOUD_NAME=<Cloudinary cloud name>
CLOUDINARY_API_KEY=<Cloudinary API key>
CLOUDINARY_API_SECRET=<Cloudinary API secret>
```

Keep all three values on the backend. Do not add them to `frontend/.env`, a `VITE_` variable, source code, or logs. The backend loads `backend/.env` at startup. Restart the backend after changing credentials.

Admin uploads require the existing bearer token and accept multipart form data:

| Endpoint | Multipart field | Response image data |
| --- | --- | --- |
| `POST /api/admin/uploads/categories/image` | `image` | `image.secure_url`, `image.public_id` |
| `POST /api/admin/uploads/products/main-image` | `image` | `image.secure_url`, `image.public_id` |
| `POST /api/admin/uploads/products/gallery-images` | `images` (repeat for each file), `currentImageCount`, optional `productId` when editing | `images[]` with `secure_url` and `public_id` |
| `DELETE /api/admin/uploads/assets` | JSON `{ "url": "..." }` | `deleted` indicates whether an unreferenced managed asset was removed |

Images must be actual JPEG, PNG, WEBP, GIF, or AVIF files, no larger than 5 MB each. Product image records continue to store `{ url, altText }`; the main image is first in the array. Category records continue to store the image URL string. Existing external and root-relative image URLs remain supported.

The gallery endpoint rolls back Cloudinary assets from the current batch if any image in the batch fails. When a saved category or product image is replaced or removed, the backend derives the public ID only from standard URLs in this app's `rose-mariya` Cloudinary folders, checks product and category records for references, then deletes the asset only when it is no longer referenced. URL variants that cannot be mapped safely are left in Cloudinary for manual review.
