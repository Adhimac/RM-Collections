import { createHash, randomBytes } from 'node:crypto';
import CheckoutSession from '../models/CheckoutSession.js';

const CHECKOUT_AUTH_TTL_MS = 30 * 60 * 1000;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export async function issueCheckoutAuthorization(guestDetails) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + CHECKOUT_AUTH_TTL_MS);
  await CheckoutSession.create({
    guestDetails,
    tokenHash: hashToken(token),
    expiresAt,
  });
  return { checkoutAuthorization: token, checkoutAuthorizationExpiresAt: expiresAt };
}

export function checkoutAuthorizationTtlMs() {
  return CHECKOUT_AUTH_TTL_MS;
}

export { hashToken as hashCheckoutAuthorization };
