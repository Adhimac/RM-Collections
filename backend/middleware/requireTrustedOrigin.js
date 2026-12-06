import { getClientOrigin } from '../config/clientOrigin.js';

export function requireTrustedOrigin(request, response, next) {
  const origin = request.get?.('origin') ?? request.headers?.origin;
  const trustedOrigin = getClientOrigin();
  if (!origin || origin === 'null' || origin !== trustedOrigin) {
    return response.status(403).json({
      success: false,
      error: { code: 'UNTRUSTED_ORIGIN', message: 'This request origin is not allowed.' },
    });
  }
  return next();
}
