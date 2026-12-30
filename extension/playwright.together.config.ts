import { defineConfig } from '@playwright/test';

/**
 * The side panel's real build against the real server, worker and database: `npm run test:e2e:together`.
 * It needs `npm install` in ../app too, and TEST_DATABASE_URL: a database of its own, by name.
 * The sites are our own copies (e2e/forms.ts). The AI is the fake one. No real site, mail or key.
 */
const PORT = Number(process.env.E2E_PORT ?? 3230);
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? '';
if (!DATABASE_URL.endsWith('_test') || DATABASE_URL.endsWith('/kaam_test')) {
  throw new Error('Set TEST_DATABASE_URL to a database of your own whose name ends in _test.');
}
const env = {
  ...{ DATABASE_URL, APP_URL: `http://localhost:${PORT}`, ENV_FILES: 'off' },
  ...{ COMPANY_LEGAL_NAME: 'Example Labs (fictional)', NEXT_TELEMETRY_DISABLED: '1' },
  ...{ PRIVACY_CONTACT_EMAIL: 'privacy@example.com', DEV_TOOLS: '1', MAIL_ADAPTER: 'dev' },
  ...{ LLM_ADAPTER: 'fake', FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json' },
  ...{ WEB_RESEARCH_ADAPTER: 'fake', FAKE_WEB_FIXTURES: './e2e/fixtures/web.json' },
  ...{ WEB_SEARCH_ADAPTER: 'fake', EMAIL_FINDER_ADAPTER: 'fake' },
  ...{ STORAGE_DIR: './storage/e2e', LOG_LEVEL: 'info' },
};

export default defineConfig({
  testDir: './e2e-together',
  timeout: 900_000,
  // A page's first visit is compiled on the spot.
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: 'list',
  use: {
    actionTimeout: 30_000,
    baseURL: env.APP_URL,
  },
  webServer: {
    command: `npm run db:migrate && npx next dev --port ${PORT}`,
    cwd: '../app',
    url: `${env.APP_URL}/sign-in`,
    reuseExistingServer: false,
    timeout: 180_000,
    env,
  },
});
