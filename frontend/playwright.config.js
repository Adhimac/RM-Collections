import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';

const frontendUrl = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';
const apiUrl = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4400/api';

function localHttpUrl(value, name) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid local HTTP URL.`);
  }
  if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
    throw new Error(`${name} must use localhost or 127.0.0.1; remote hosts are blocked by the E2E safety guard.`);
  }
  return parsed;
}

const frontend = localHttpUrl(frontendUrl, 'E2E_BASE_URL');
localHttpUrl(apiUrl, 'E2E_API_BASE_URL');
const mongoUri = process.env.E2E_MONGO_URI;

if (mongoUri) {
  let mongo;
  try {
    mongo = new URL(mongoUri);
  } catch {
    throw new Error('E2E_MONGO_URI must be a local MongoDB replica-set URI.');
  }
  const databaseName = decodeURIComponent(mongo.pathname.replace(/^\//, ''));
  if (
    !['mongodb:', 'mongodb+srv:'].includes(mongo.protocol) ||
    !['127.0.0.1', 'localhost'].includes(mongo.hostname) ||
    mongo.port && mongo.port !== '27017' ||
    mongo.username || mongo.password ||
    mongo.searchParams.get('replicaSet') !== 'rs0' ||
    !/^rose_mariya_e2e_[a-z0-9_-]+$/i.test(databaseName) ||
    databaseName.toLowerCase() === 'rose_mariya_collections'
  ) {
    throw new Error('E2E_MONGO_URI must target a credential-free local rs0 database named rose_mariya_e2e_<unique-name>. No other database is allowed.');
  }
  if (!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD || !process.env.E2E_JWT_SECRET) {
    throw new Error('Live E2E mode requires E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, and E2E_JWT_SECRET from dedicated test environment variables.');
  }
  if (process.env.E2E_RAZORPAY_KEY_ID && !process.env.E2E_RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
    throw new Error('Only Razorpay Test Mode key IDs are accepted by the E2E server configuration.');
  }
}

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/globalSetup.js',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  outputDir: 'test-results/artifacts',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: frontend.href,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    viewport: { width: 1280, height: 900 },
    launchOptions: { args: ['--no-sandbox'] },
  },
});
