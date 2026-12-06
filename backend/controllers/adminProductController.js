import {
  createAdminProduct,
  deactivateAdminProduct,
  getAdminProduct,
  listAdminProducts,
  setAdminProductStatus,
  updateAdminProduct,
} from '../services/adminProductService.js';
import { sendAdminCatalogError } from './adminCatalogController.js';

export async function createProduct(request, response) {
  try {
    const product = await createAdminProduct(request.body);
    return response.status(201).json({ success: true, product });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function listProducts(request, response) {
  try {
    return response
      .status(200)
      .json({ success: true, ...(await listAdminProducts(request.query)) });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function getProduct(request, response) {
  try {
    return response
      .status(200)
      .json({ success: true, product: await getAdminProduct(request.params.id) });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function updateProduct(request, response) {
  try {
    return response
      .status(200)
      .json({ success: true, product: await updateAdminProduct(request.params.id, request.body) });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function deleteProduct(request, response) {
  try {
    const product = await deactivateAdminProduct(request.params.id);
    return response.status(200).json({ success: true, message: 'Product deactivated.', product });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function patchProductStatus(request, response) {
  if (
    !request.body ||
    typeof request.body !== 'object' ||
    Array.isArray(request.body) ||
    Object.keys(request.body).some((key) => key !== 'status')
  ) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'Only the status field is accepted.' },
    });
  }
  try {
    const product = await setAdminProductStatus(request.params.id, request.body?.status);
    return response.status(200).json({ success: true, product });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}
