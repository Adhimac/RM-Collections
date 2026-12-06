import {
  getProductById,
  getProductBySlug,
  listCategories,
  listProducts,
  ProductNotFoundError,
  ProductQueryError,
} from '../services/productService.js';

function sendError(response, error) {
  if (error instanceof ProductQueryError || error instanceof ProductNotFoundError) {
    return response.status(error.statusCode).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  return response.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
}

export async function getProducts(request, response) {
  try {
    return response.status(200).json({ success: true, ...(await listProducts(request.query)) });
  } catch (error) {
    return sendError(response, error);
  }
}

export async function getProduct(request, response) {
  try {
    const product = await getProductById(request.params.id);
    return response.status(200).json({ success: true, product });
  } catch (error) {
    return sendError(response, error);
  }
}

export async function getProductByProductSlug(request, response) {
  try {
    const product = await getProductBySlug(request.params.slug);
    return response.status(200).json({ success: true, product });
  } catch (error) {
    return sendError(response, error);
  }
}

export async function getCategories(_request, response) {
  try {
    return response.status(200).json({ success: true, categories: await listCategories() });
  } catch (error) {
    return sendError(response, error);
  }
}
