import mongoose from 'mongoose';
import { AdminCategoryError } from '../services/adminCategoryService.js';
import { AdminCatalogError } from '../services/adminProductService.js';

export function sendAdminCatalogError(response, error) {
  if (error instanceof AdminCatalogError || error instanceof AdminCategoryError) {
    return response.status(error.statusCode).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(
      Object.entries(error.errors).map(([field, issue]) => [field, issue.message])
    );
    return response.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Submitted data is invalid.', fields },
    });
  }
  if (error instanceof mongoose.Error.CastError) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_DATA', message: 'Submitted data contains an invalid value.' },
    });
  }
  if (error?.code === 11000) {
    const fields = Object.keys(error.keyPattern ?? error.keyValue ?? {});
    return response.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_VALUE',
        message: 'A record with one of these unique values already exists.',
        fields,
      },
    });
  }
  return response.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
}
