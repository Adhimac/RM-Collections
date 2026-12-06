export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'
).replace(/\/+$/, '');
const CACHE_TTL_MS = 15_000;
const responseCache = new Map();

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function buildQuery(params = {}) {
  const query = new URLSearchParams();
  Object.keys(params)
    .sort()
    .forEach((key) => {
      const value = params[key];
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    });
  return query.toString();
}

async function getJson(path, { force = false } = {}) {
  const url = `${API_BASE_URL}${path}`;
  const cached = responseCache.get(url);

  if (!force && cached?.value && cached.expiresAt > Date.now()) return cached.value;
  if (!force && cached?.promise) return cached.promise;

  const entry = { promise: null, value: null, expiresAt: 0 };
  entry.promise = fetch(url, { headers: { Accept: 'application/json' } })
    .then(async (response) => {
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new ApiError('The server returned an unreadable response.', {
          status: response.status,
          code: 'INVALID_API_RESPONSE',
        });
      }

      if (!response.ok || payload?.success === false) {
        throw new ApiError(payload?.error?.message || 'The catalogue request failed.', {
          status: response.status,
          code: payload?.error?.code || 'API_ERROR',
        });
      }
      entry.value = payload;
      entry.expiresAt = Date.now() + CACHE_TTL_MS;
      entry.promise = null;
      return payload;
    })
    .catch((error) => {
      if (responseCache.get(url) === entry) responseCache.delete(url);
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        'Could not connect to the catalogue. Check your connection and try again.',
        {
          code: 'NETWORK_ERROR',
        }
      );
    });

  responseCache.set(url, entry);
  return entry.promise;
}

export async function fetchProducts(params = {}, options = {}) {
  const query = buildQuery(params);
  const payload = await getJson(`/products${query ? `?${query}` : ''}`, options);
  if (!Array.isArray(payload.items) || !payload.pagination) {
    throw new ApiError('The product response has an unexpected format.', {
      code: 'INVALID_API_RESPONSE',
    });
  }
  return { items: payload.items, pagination: payload.pagination };
}

export async function fetchProductById(id, options = {}) {
  const payload = await getJson(`/products/${encodeURIComponent(id)}`, options);
  if (!payload.product || typeof payload.product.id !== 'string') {
    throw new ApiError('The product response has an unexpected format.', {
      code: 'INVALID_API_RESPONSE',
    });
  }
  return payload.product;
}

export async function fetchCategories(options = {}) {
  const payload = await getJson('/categories', options);
  if (!Array.isArray(payload.categories)) {
    throw new ApiError('The category response has an unexpected format.', {
      code: 'INVALID_API_RESPONSE',
    });
  }
  return payload.categories;
}
