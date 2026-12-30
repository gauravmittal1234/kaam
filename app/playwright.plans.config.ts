import { defineConfig } from '@playwright/test';
import base, { SERVER_ENV } from './playwright.config';

/**
 * The browser tests for plans and passes: the same app with plans open and stand-in payments.
 * It has its own servers because plans are off by default, and every other spec must see that.
 */
const PORT = Number(process.env.E2E_PLANS_PORT ?? Number(process.env.E2E_PORT ?? 3110) + 40);
const APP_URL = `http://localhost:${PORT}`;

const env = {
  ...SERVER_ENV,
  APP_URL,
  PLANS_OPEN_FROM: '2026-01-01',
  PAYMENTS_ADAPTER: 'fake',
  // Off, as on the server. E2E_FOUNDING_OFFER=yes runs the tests of the founding offer instead.
  FOUNDING_OFFER: process.env.E2E_FOUNDING_OFFER ?? '',
  STORAGE_DIR: './storage/e2e-plans',
};

export default defineConfig({
  ...base,
  // The development server builds a page the first time it opens, which can take seconds.
  expect: { timeout: 15_000 },
  testDir: './e2e-plans',
  use: { ...base.use, baseURL: APP_URL },
  webServer: [
    {
      name: 'web',
      command: `npx next dev --port ${PORT}`,
      url: `${APP_URL}/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
      env,
    },
    {
      name: 'worker',
      command: 'npx tsx src/worker/main.ts',
      wait: { stdout: /worker\.started/ },
      stdout: 'pipe',
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...env, NODE_ENV: 'development' },
    },
  ],
});
