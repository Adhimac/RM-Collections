const buckets = new Map();

export function createRateLimit({ windowMs, maxRequests, code = 'RATE_LIMITED' }) {
  return function rateLimit(request, response, next) {
    const now = Date.now();
    const key = `${code}:${request.ip || request.socket.remoteAddress || 'unknown'}`;
    if (!buckets.has(key) && buckets.size >= 10_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
      while (buckets.size >= 10_000) buckets.delete(buckets.keys().next().value);
    }
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      response.set('Retry-After', String(retryAfter));
      return response.status(429).json({
        success: false,
        error: { code, message: 'Too many checkout requests. Please try again shortly.' },
      });
    }
    return next();
  };
}

export const guestAuthorizationRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  code: 'GUEST_CHECKOUT_RATE_LIMITED',
});

export const couponValidationRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  code: 'COUPON_VALIDATION_RATE_LIMITED',
});

export const orderCreationRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  maxRequests: 12,
  code: 'ORDER_RATE_LIMITED',
});

export const paymentCreationRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  code: 'PAYMENT_CREATE_RATE_LIMITED',
});

export const paymentVerificationRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  code: 'PAYMENT_VERIFY_RATE_LIMITED',
});
