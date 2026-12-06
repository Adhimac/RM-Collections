const ORDER_NUMBER_PATTERN = /^RM\d{8}[A-F0-9]{12}$/;
const COOKIE_PATHS = {
  order: '/api/orders',
  payment: '/api/payments',
};

export function orderAccessCookieName(orderNumber, scope = 'order') {
  if (!ORDER_NUMBER_PATTERN.test(orderNumber) || !COOKIE_PATHS[scope]) return null;
  return `rm_${scope}_access_${orderNumber}`;
}

export function readOrderAccessCookie(request, orderNumber, scope = 'order') {
  const name = orderAccessCookieName(orderNumber, scope);
  if (!name) return undefined;
  const cookieHeader = request.get?.('cookie') ?? request.headers?.cookie ?? '';
  let found;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    if (found !== undefined) return undefined;
    try {
      found = decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return found;
}

export function setOrderAccessCookies(response, orderNumber, token, expiresAt, now = Date.now()) {
  const expiresAtMs = new Date(expiresAt).getTime();
  const maxAge = expiresAtMs - now;
  if (!Number.isFinite(maxAge) || maxAge <= 0) return false;

  const secure = process.env.NODE_ENV === 'production';
  const baseOptions = {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    maxAge,
  };
  for (const scope of Object.keys(COOKIE_PATHS)) {
    const name = orderAccessCookieName(orderNumber, scope);
    if (!name) return false;
    response.cookie(name, token, { ...baseOptions, path: COOKIE_PATHS[scope] });
  }
  return true;
}

export function clearOrderAccessCookie(response, orderNumber, scope = 'payment') {
  const name = orderAccessCookieName(orderNumber, scope);
  if (!name) return false;
  const secure = process.env.NODE_ENV === 'production';
  response.clearCookie(name, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: COOKIE_PATHS[scope],
  });
  return true;
}
