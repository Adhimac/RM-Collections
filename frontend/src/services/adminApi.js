import { API_BASE_URL } from './api';

export class AdminRequestError extends Error {
  constructor(message, status = 0, code = 'API_ERROR') {
    super(message);
    this.name = 'AdminRequestError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', token, body, onUnauthorized } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new AdminRequestError(
      'Could not connect to the server. Check your connection and retry.'
    );
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new AdminRequestError('The server returned an unreadable response.', response.status);
  }
  if (response.status === 401 && token) onUnauthorized?.();
  if (!response.ok || payload?.success === false) {
    throw new AdminRequestError(
      payload?.error?.message || 'The request could not be completed.',
      response.status,
      payload?.error?.code
    );
  }
  return payload;
}

export const adminLogin = (email, password) =>
  request('/admin/login', { method: 'POST', body: { email, password } });

function uploadRequest(path, token, formData, onProgress, onUnauthorized) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener('error', () =>
      reject(new AdminRequestError('Could not connect to the server. Check your connection and retry.'))
    );
    xhr.addEventListener('abort', () => reject(new AdminRequestError('The upload was cancelled.')));
    xhr.addEventListener('load', () => {
      let payload;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new AdminRequestError('The server returned an unreadable response.', xhr.status));
        return;
      }
      if (xhr.status === 401 && token) onUnauthorized?.();
      if (xhr.status < 200 || xhr.status >= 300 || payload?.success === false) {
        reject(
          new AdminRequestError(
            payload?.error?.message || 'The upload could not be completed.',
            xhr.status,
            payload?.error?.code
          )
        );
        return;
      }
      resolve(payload);
    });
    // Do not set Content-Type: the browser adds the multipart boundary.
    xhr.send(formData);
  });
}

export const adminApi = {
  cleanupUploadedAsset(token, url, onUnauthorized) {
    return request('/admin/uploads/assets', {
      method: 'DELETE',
      token,
      body: { url },
      onUnauthorized,
    });
  },
  uploadCategoryImage(token, file, onProgress, onUnauthorized) {
    const data = new FormData();
    data.append('image', file);
    return uploadRequest('/admin/uploads/categories/image', token, data, onProgress, onUnauthorized);
  },
  uploadProductMainImage(token, file, onProgress, onUnauthorized) {
    const data = new FormData();
    data.append('image', file);
    return uploadRequest('/admin/uploads/products/main-image', token, data, onProgress, onUnauthorized);
  },
  uploadProductGalleryImages(token, files, productId, currentImageCount, onProgress, onUnauthorized) {
    const data = new FormData();
    if (productId) data.append('productId', productId);
    data.append('currentImageCount', String(currentImageCount));
    for (const file of files) data.append('images', file);
    return uploadRequest('/admin/uploads/products/gallery-images', token, data, onProgress, onUnauthorized);
  },
  products(token, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/products${query ? `?${query}` : ''}`, { token, onUnauthorized });
  },
  product: (token, id, onUnauthorized) =>
    request(`/admin/products/${encodeURIComponent(id)}`, { token, onUnauthorized }),
  saveProduct: (token, product, id, onUnauthorized) =>
    request(`/admin/products${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      token,
      body: product,
      onUnauthorized,
    }),
  productStatus: (token, id, status, onUnauthorized) =>
    request(`/admin/products/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      token,
      body: { status },
      onUnauthorized,
    }),
  coupons(token, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/coupons${query ? `?${query}` : ''}`, { token, onUnauthorized });
  },
  coupon: (token, id, onUnauthorized) =>
    request(`/admin/coupons/${encodeURIComponent(id)}`, { token, onUnauthorized }),
  saveCoupon: (token, coupon, id, onUnauthorized) =>
    request(`/admin/coupons${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PATCH' : 'POST',
      token,
      body: coupon,
      onUnauthorized,
    }),
  couponStatus: (token, id, isActive, onUnauthorized) =>
    request(`/admin/coupons/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      token,
      body: { isActive },
      onUnauthorized,
    }),
  deleteProduct: (token, id, onUnauthorized) =>
    request(`/admin/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
      onUnauthorized,
    }),
  categories(token, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/categories${query ? `?${query}` : ''}`, { token, onUnauthorized });
  },
  orders(token, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/orders${query ? `?${query}` : ''}`, { token, onUnauthorized });
  },
  order: (token, id, onUnauthorized) =>
    request(`/admin/orders/${encodeURIComponent(id)}`, { token, onUnauthorized }),
  orderStatus: (token, id, status, onUnauthorized) =>
    request(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      token,
      body: { status },
      onUnauthorized,
    }),
  customers(token, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/customers${query ? `?${query}` : ''}`, { token, onUnauthorized });
  },
  customer: (token, id, onUnauthorized) =>
    request(`/admin/customers/${encodeURIComponent(id)}`, { token, onUnauthorized }),
  customerOrders(token, id, params, onUnauthorized) {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/customers/${encodeURIComponent(id)}/orders${query ? `?${query}` : ''}`, {
      token,
      onUnauthorized,
    });
  },
  saveCategory: (token, category, id, onUnauthorized) =>
    request(`/admin/categories${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      token,
      body: category,
      onUnauthorized,
    }),
  categoryStatus: (token, id, status, onUnauthorized) =>
    request(`/admin/categories/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      token,
      body: { status },
      onUnauthorized,
    }),
  deleteCategory: (token, id, onUnauthorized) =>
    request(`/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
      onUnauthorized,
    }),
};
