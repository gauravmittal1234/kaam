import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against their own dev server (port 3110) and the test
 * database, so they never touch development data. /dev/mailbox exists only on a
 * development server with DEV_TOOLS=1, which is why this does not use a production
 * build; `playwright.prod.config.ts` covers the production build.
 */
/** `E2E_PORT` lets two checkouts run their browser tests at the same time. */
const PORT = Number(process.env.E2E_PORT ?? 3110);
/** The public website, served from its own origin as it will be when it is live. */
const SITE_PORT = Number(process.env.E2E_SITE_PORT ?? PORT + 1);
export const SITE_URL = `http://localhost:${SITE_PORT}`;
/** Chromium plays a test tone as the microphone and does not ask for permission. */
const FAKE_MICROPHONE = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';

/**
 * The servers, and the scripts the tests start, read no .env file: this computer's real
 * settings must not decide a test. Only a run with the real AI (LIVE_LLM=1) needs them.
 */
const ENV_FILES = process.env.LIVE_LLM === '1' ? '' : 'off';
process.env.ENV_FILES = ENV_FILES;

/**
 * The web server and the background worker share these. The AI is the fake adapter,
 * answering from a fixtures file, and uploads go to their own folder.
 */
export const SERVER_ENV = {
  ENV_FILES,
  DATABASE_URL: TEST_DATABASE_URL,
  APP_URL: `http://localhost:${PORT}`,
  SITE_URL,
  // Made up. Without them the website is the private-testing one, which has no form.
  COMPANY_LEGAL_NAME: 'Example Labs (fictional)',
  PRIVACY_CONTACT_EMAIL: 'privacy@example.com',
  // Off by default: see src/modules/preview/preview.test.ts for that.
  PREVIEW_ENABLED: '1',
  CHECK_ENABLED: '1',
  PREVIEW_RESUME_ENABLED: '1',
  INVITE_REQUESTS_ENABLED: '1',
  NEXT_TELEMETRY_DISABLED: '1',
  // /dev/mailbox, where the tests read sign-in codes.
  DEV_TOOLS: '1',
  LLM_ADAPTER: 'fake',
  FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
  // The made-up company website the pitch research reads. Nothing real is fetched.
  WEB_RESEARCH_ADAPTER: 'fake',
  FAKE_WEB_FIXTURES: './e2e/fixtures/web.json',
  WEB_SEARCH_ADAPTER: 'fake',
  EMAIL_FINDER_ADAPTER: 'fake',
  // Candidate mail goes to the development mailbox table. No email is sent to anyone.
  MAIL_ADAPTER: 'dev',
  // The worker looks for due follow-ups and new replies every few seconds, not minutes.
  OUTREACH_TICK_SECONDS: '3',
  STORAGE_DIR: './storage/e2e',
  LOG_LEVEL: 'info',
};

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A page's first visit is compiled on the spot, which can take GitHub's machines over 5 s.
  // E2E_SLOW=1 allows more here, for a run while other work keeps the computer busy: with its
  // memory full, one first visit took 20 s. A page that never comes still fails.
  timeout: process.env.E2E_SLOW ? 90_000 : 30_000,
  expect: { timeout: process.env.E2E_SLOW ? 45_000 : process.env.CI ? 15_000 : 5_000 },
  // On CI, stop by ourselves before the job's limit does, so the report is still written.
  globalTimeout: process.env.CI ? 20 * 60_000 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // A click that cannot land fails with the reason, instead of using up the whole test.
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-1440',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        launchOptions: { args: FAKE_MICROPHONE },
      },
    },
    {
      name: 'phone-375',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 812 },
        hasTouch: true,
        isMobile: true,
        launchOptions: { args: FAKE_MICROPHONE },
      },
    },
  ],
  webServer: [
    {
      name: 'web',
      command: `npx next dev --port ${PORT}`,
      url: `http://localhost:${PORT}/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: SERVER_ENV,
    },
    {
      name: 'site',
      command: 'npx tsx scripts/site.ts',
      url: `${SITE_URL}/start.html`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: SERVER_ENV,
    },
    {
      // Reads resumes in the background, exactly as `npm run worker` does.
      name: 'worker',
      command: 'npx tsx src/worker/main.ts',
      wait: { stdout: /worker\.started/ },
      stdout: 'pipe',
      reuseExistingServer: false,
      timeout: 60_000,
      // `npm run worker` does the same: the worker will not start without being told.
      env: { ...SERVER_ENV, NODE_ENV: 'development' },
    },
  ],
});
