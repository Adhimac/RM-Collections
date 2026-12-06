import {
  createAdminCategory,
  deleteAdminCategory,
  listAdminCategories,
  setAdminCategoryStatus,
  updateAdminCategory,
} from '../services/adminCategoryService.js';
import { sendAdminCatalogError } from './adminCatalogController.js';

export async function createCategory(request, response) {
  try {
    const category = await createAdminCategory(request.body);
    return response.status(201).json({ success: true, category });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function listCategories(request, response) {
  try {
    return response
      .status(200)
      .json({ success: true, ...(await listAdminCategories(request.query)) });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function updateCategory(request, response) {
  try {
    const category = await updateAdminCategory(request.params.id, request.body);
    return response.status(200).json({ success: true, category });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function deleteCategory(request, response) {
  try {
    const category = await deleteAdminCategory(request.params.id);
    return response.status(200).json({ success: true, message: 'Category deleted.', category });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}

export async function patchCategoryStatus(request, response) {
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
    const category = await setAdminCategoryStatus(request.params.id, request.body?.status);
    return response.status(200).json({ success: true, category });
  } catch (error) {
    return sendAdminCatalogError(response, error);
  }
}
