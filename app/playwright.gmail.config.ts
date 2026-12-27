import { defineConfig } from '@playwright/test';
import { FAKE_CLIENT_ID, FAKE_CLIENT_SECRET } from './src/test/fake-google';
import base, { SERVER_ENV } from './playwright.config';

/**
 * The browser tests for Connect Gmail: the same app with MAIL_ADAPTER=gmail, pointed at a
 * stand-in for Google on this machine (src/test/fake-google.ts). Google itself is never
 * contacted. It has its own servers so that every other spec keeps the development mailbox.
 */
const PORT = Number(process.env.E2E_GMAIL_PORT ?? Number(process.env.E2E_PORT ?? 3110) + 20);
const GOOGLE_PORT = Number(process.env.E2E_GOOGLE_PORT ?? PORT + 1);
const APP_URL = `http://localhost:${PORT}`;
export const FAKE_GOOGLE_URL = `http://127.0.0.1:${GOOGLE_PORT}`;

const env = {
  ...SERVER_ENV,
  APP_URL,
  MAIL_ADAPTER: 'gmail',
  // Made up. The real client in .env is never read.
  GOOGLE_CLIENT_ID: FAKE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: FAKE_CLIENT_SECRET,
  GOOGLE_TEST_BASE_URL: FAKE_GOOGLE_URL,
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  STORAGE_DIR: './storage/e2e-gmail',
};

export default defineConfig({
  // The development server builds a page the first time it opens, which can take seconds.
  expect: { timeout: 15_000 },
  ...base,
  testDir: './e2e-gmail',
  use: { ...base.use, baseURL: APP_URL },
  webServer: [
    {
      name: 'google',
      command: 'npx tsx e2e-gmail/fake-google.ts',
      wait: { stdout: /fake-google\.started/ },
      stdout: 'pipe',
      reuseExistingServer: false,
      timeout: 30_000,
      env: { FAKE_GOOGLE_PORT: String(GOOGLE_PORT), APP_URL },
    },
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
