import { AdminAuthError, loginAdmin } from '../services/adminService.js';

export async function adminLogin(request, response) {
  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'Request body must be an object.' },
    });
  }
  if (
    Object.keys(body).some((key) => !['email', 'password'].includes(key)) ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string'
  ) {
    return response.status(400).json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'Only email and password are accepted.' },
    });
  }

  try {
    const result = await loginAdmin(body);
    return response.status(200).json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AdminAuthError) {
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
}
