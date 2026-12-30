import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { closeTour, fictionalEmail, readSignInCode, requestCode } from '../e2e/helpers';

const APP_DIR = path.resolve(__dirname, '..');
const EXTENSION = path.resolve(APP_DIR, '../extension');
const DIST = path.join(EXTENSION, 'dist-panel-e2e');

export interface SitePage {
  url: string;
  html: string;
}
export interface PanelWorld {
  context: BrowserContext;
  /** The app, signed in, at the width of a computer. */
  app: Page;
  /** The panel's own page, in a tab. */
  panel: Page;
  email: string;
  /** Give the person the sample profile and jobs. */
  seed: () => void;
  connect: () => Promise<void>;
  clickIconOn: (page: SitePage) => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * The side panel's real build in Chromium, connected to the real app by a real code. A test
 * cannot click Chrome's toolbar or see a side panel, so the click is handed to the extension
 * by Chrome's own event, and the panel's page is opened in a tab. The click itself is for a
 * person: `docs/TEST_GUIDE.md`. The job pages are our own small ones: nothing goes to a site.
 */
export async function startPanel(baseURL: string, pages: SitePage[]): Promise<PanelWorld> {
  execFileSync('node', ['build-panel.mjs', '--e2e'], {
    cwd: EXTENSION,
    env: { ...process.env, ROLISH_ORIGIN: new URL(baseURL).origin },
  });
  const folder = mkdtempSync(path.join(tmpdir(), 'rolish-panel-'));
  const context = await chromium.launchPersistentContext(folder, {
    channel: 'chromium',
    headless: true,
    baseURL,
    viewport: { width: 380, height: 820 },
    deviceScaleFactor: 2,
    permissions: ['clipboard-read', 'clipboard-write'],
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  // Our own pages under the addresses of real sites. Whatever else they ask for is refused.
  await context.route(/^https:/, (route) => {
    const page = pages.find(({ url }) => url === route.request().url());
    return page ? route.fulfill({ contentType: 'text/html', body: page.html }) : route.abort();
  });
  const worker = async () =>
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));

  const app = await context.newPage();
  await app.setViewportSize({ width: 1440, height: 900 });
  const email = fictionalEmail('panel');
  await requestCode(app, email);
  const browser = await chromium.launch();
  await app.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await browser.close();
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app).toHaveURL(/\/home$/);
  await closeTour(app);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL((await worker()).url()).host}/panel.html`);
  const site = await context.newPage();
  await panel.bringToFront();

  return {
    ...{ context, app, panel, email },
    seed: () =>
      void execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
        cwd: APP_DIR,
        env: {
          ...process.env,
          DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
          LLM_ADAPTER: 'fake',
          FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
          LOG_LEVEL: 'error',
        },
        stdio: 'pipe',
        timeout: 60_000,
      }),
    connect: async () => {
      await app.goto('/network/side-panel');
      await app.getByRole('button', { name: 'Get a code' }).click();
      const code = (await app.getByTestId('pairing-code').innerText()).trim();
      await panel.bringToFront();
      // The last letter connects: there is nothing to press.
      await panel.getByLabel('Paste it here').fill(code.toLowerCase());
      await expect(panel.getByRole('tab', { name: 'This page' })).toBeVisible();
    },
    clickIconOn: async ({ url }) => {
      await site.goto(url);
      await (
        await worker()
      ).evaluate(async (address) => {
        const { chrome } = globalThis as unknown as {
          chrome: {
            tabs: { query(of: object): Promise<{ id: number; windowId: number; url?: string }[]> };
            action: { onClicked: { dispatch(tab: object): void } };
          };
        };
        const tab = (await chrome.tabs.query({})).find((item) => item.url === address);
        if (!tab) throw new Error('The page is not open.');
        chrome.action.onClicked.dispatch(tab);
      }, url);
      await panel.bringToFront();
    },
    stop: async () => {
      await context.close();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
