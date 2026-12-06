import { AdminAuthError, getActiveAdmin, verifyAdminToken } from '../services/adminService.js';

export default async function adminAuth(request, response, next) {
  const authorization = request.get('authorization') || '';
  const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(authorization);
  if (!match) {
    return response.status(401).json({
      success: false,
      error: { code: 'AUTHENTICATION_REQUIRED', message: 'Admin authentication is required.' },
    });
  }

  try {
    const { adminId } = verifyAdminToken(match[1]);
    request.admin = await getActiveAdmin(adminId);
    return next();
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
