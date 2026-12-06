import { useCallback, useMemo } from 'react';
import { fetchCategories, fetchProductById, fetchProducts } from '../services/api';
import useApiResource from './useApiResource';

function queryString(params) {
  return Object.keys(params)
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
    .join('&');
}

export function useCatalogProducts(params, enabled = true) {
  const key = queryString(params);
  const stableParams = useMemo(() => {
    const parsed = new URLSearchParams(key);
    return Object.fromEntries(parsed.entries());
  }, [key]);
  const resourceKey = enabled ? `products:${key}` : null;
  const load = useCallback(({ force }) => fetchProducts(stableParams, { force }), [stableParams]);
  return useApiResource(resourceKey, load);
}

export function useCatalogCategories() {
  const load = useCallback(({ force }) => fetchCategories({ force }), []);
  return useApiResource('categories', load);
}

export function useCatalogProduct(id) {
  const resourceKey = id ? `product:${id}` : null;
  const load = useCallback(({ force }) => fetchProductById(id, { force }), [id]);
  return useApiResource(resourceKey, load);
}
