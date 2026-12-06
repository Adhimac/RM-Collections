export function getClientOrigin() {
  return process.env.CLIENT_ORIGIN || 'http://localhost:5173';
}
