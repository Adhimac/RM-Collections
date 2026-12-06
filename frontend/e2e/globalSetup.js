import process from 'node:process';

export default async function globalSetup() {
  const frontendUrl = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';
  const frontend = await fetch(frontendUrl);
  if (!frontend.ok) {
    throw new Error(`E2E frontend is not available at E2E_BASE_URL (HTTP ${frontend.status}). Start the local Vite server as described in E2E_TESTING.md.`);
  }

  if (process.env.E2E_MONGO_URI) {
    const apiUrl = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4400/api';
    let health;
    try {
      health = await fetch(`${apiUrl.replace(/\/$/, '')}/health`);
    } catch {
      throw new Error('Live E2E backend is not available at E2E_API_BASE_URL. Start the backend with MONGO_URI set to E2E_MONGO_URI.');
    }
    if (!health.ok) throw new Error(`Live E2E backend health check failed with HTTP ${health.status}.`);
  }
}
