import { defineConfig } from '@playwright/test';
import base, { SERVER_ENV } from './playwright.config';

/**
 * The app as it is once anybody may sign in: no invites, plans open while no payment can be taken
 * yet, and pitches that go from the person's own email because Rolish sends none itself.
 */
const PORT = Number(process.env.E2E_OPEN_PORT ?? Number(process.env.E2E_PORT ?? 3110) + 60);
const APP_URL = `http://localhost:${PORT}`;

const env = {
  ...SERVER_ENV,
  APP_URL,
  INVITED_EMAILS: 'everyone',
  PLANS_OPEN_FROM: '2026-01-01',
  PAYMENTS_ADAPTER: 'off',
  MAIL_ADAPTER: 'off',
  STORAGE_DIR: './storage/e2e-open',
};

export default defineConfig({
  ...base,
  // The development server builds a page the first time it opens, which can take seconds.
  expect: { timeout: 20_000 },
  testDir: './e2e-open',
  use: { ...base.use, baseURL: APP_URL },
  projects: base.projects?.map((project) =>
    project.name === 'phone-375'
      ? {
          ...project,
          name: 'phone-390',
          use: { ...project.use, viewport: { width: 390, height: 844 } },
        }
      : project,
  ),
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
