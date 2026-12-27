import { defineConfig, devices } from '@playwright/test';

/**
 * Against a Rolish server that is already running in production mode with the private lock on:
 * the one deploy/test/server.sh sets up. SERVER_URL is its address. The server must send its
 * notices to the receiver started here, and must invite INVITED and nobody else.
 */
const SINK_PORT = Number(process.env.E2E_SINK_PORT ?? 3191);

export const SINK_URL = `http://127.0.0.1:${SINK_PORT}`;
export const SINK_SECRET = 'server-test-notice-secret-not-a-real-one';
export const INVITED = 'asha.invited@example.test';

export default defineConfig({
  testDir: './e2e-server',
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: process.env.SERVER_URL,
    // The test server's certificate is its own.
    ignoreHTTPSErrors: true,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'server', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx tsx e2e-prod/notice-sink.ts',
    url: `${SINK_URL}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { SINK_PORT: String(SINK_PORT), NOTIFY_WEBHOOK_SECRET: SINK_SECRET },
  },
});
