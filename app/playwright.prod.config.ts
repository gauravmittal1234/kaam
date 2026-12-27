import { defineConfig, devices } from '@playwright/test';

/**
 * Production-mode smoke test: `next build`, then `next start` on its own port, against
 * the test database. It exists because the main browser tests run a development server,
 * which sends a looser Content-Security-Policy and has the development tools on.
 *
 * The production build refuses the development mailbox, so sign-in notices go through
 * the real webhook adapter to a small receiver on this machine (e2e-prod/notice-sink.ts).
 * Every value below is a throwaway for this run.
 */
const PORT = Number(process.env.E2E_PROD_PORT ?? 3120);
/** For the server that must refuse to start: never the port the running one uses. */
export const REFUSED_PORT = PORT + 2;
const SINK_PORT = Number(process.env.E2E_SINK_PORT ?? 3191);
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';

export const SINK_URL = `http://127.0.0.1:${SINK_PORT}`;
export const SINK_SECRET = 'smoke-test-notice-secret-not-a-real-one';

// Neither the servers nor what the tests start read this computer's .env files.
process.env.ENV_FILES = 'off';

export const PRODUCTION_SERVER_ENV = {
  ENV_FILES: 'off',
  DATABASE_URL: TEST_DATABASE_URL,
  // Production takes only an https address. The server itself speaks http, as it does behind
  // the host's proxy; the tests that follow this address go straight to the server.
  APP_URL: `https://localhost:${PORT}`,
  AUTH_SECRET: 'smoke-test-auth-secret-not-a-real-one-0123456789',
  TRUSTED_PROXY_HOPS: '0',
  INVITED_EMAILS: 'everyone',
  NOTIFY_ADAPTER: 'webhook',
  NOTIFY_WEBHOOK_URL: `${SINK_URL}/notices`,
  NOTIFY_WEBHOOK_SECRET: SINK_SECRET,
  STORAGE_DIR: './storage/e2e-prod',
  NEXT_TELEMETRY_DISABLED: '1',
  LOG_LEVEL: 'info',
};

export default defineConfig({
  testDir: './e2e-prod',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, actionTimeout: 15_000, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'production-build',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      name: 'notice-sink',
      command: 'npx tsx e2e-prod/notice-sink.ts',
      url: `${SINK_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { SINK_PORT: String(SINK_PORT), NOTIFY_WEBHOOK_SECRET: SINK_SECRET },
    },
    {
      name: 'web',
      command: `npx next build && npx next start --port ${PORT}`,
      url: `http://localhost:${PORT}/sign-in`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: PRODUCTION_SERVER_ENV,
    },
  ],
});
