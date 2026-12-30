import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { closeTour, fictionalEmail, readSignInCode, requestCode } from '../e2e/helpers';

/**
 * The side panel's real build in Chromium, connected to the real app by a real code. A test
 * cannot click Chrome's toolbar or see a side panel, so the click is handed to the extension
 * by Chrome's own event, and the panel's page is opened in a tab. The click itself is for a
 * person: `docs/TEST_GUIDE.md`. Nothing goes to LinkedIn: the panel only gets an address.
 */
const APP_DIR = path.resolve(__dirname, '..');
const EXTENSION = path.resolve(APP_DIR, '../extension');
const DIST = path.join(EXTENSION, 'dist-panel-e2e');
const JOB = 'Senior Product Manager, Checkout';

let folder: string;
let context: BrowserContext;

test.beforeEach(async ({ baseURL }) => {
  execFileSync('node', ['build-panel.mjs', '--e2e'], {
    cwd: EXTENSION,
    env: { ...process.env, ROLISH_ORIGIN: new URL(baseURL as string).origin },
  });
  folder = mkdtempSync(path.join(tmpdir(), 'rolish-panel-'));
  context = await chromium.launchPersistentContext(folder, {
    channel: 'chromium',
    headless: true,
    baseURL,
    viewport: { width: 360, height: 820 },
    permissions: ['clipboard-read', 'clipboard-write'],
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
});
test.afterEach(async () => {
  await context.close();
  rmSync(folder, { recursive: true, force: true });
});

async function signIn(baseURL: string): Promise<{ app: Page; email: string }> {
  const app = await context.newPage();
  await app.setViewportSize({ width: 1280, height: 900 });
  const email = fictionalEmail('panel');
  await requestCode(app, email);
  const browser = await chromium.launch();
  await app.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await browser.close();
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app).toHaveURL(/\/home$/);
  await closeTour(app);
  return { app, email };
}

const worker = async () =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));

/** What Chrome tells the extension when its icon is clicked on a page with this address. */
async function clickIconOn(url: string): Promise<void> {
  await (
    await worker()
  ).evaluate(async (address) => {
    const { chrome } = globalThis as unknown as {
      chrome: {
        windows: { getLastFocused(): Promise<{ id: number }> };
        action: { onClicked: { dispatch(tab: object): void } };
      };
    };
    const { id } = await chrome.windows.getLastFocused();
    chrome.action.onClicked.dispatch({ windowId: id, url: address });
  }, url);
}

test('someone on LinkedIn is added, matched to jobs and written to, without reading LinkedIn', async ({
  baseURL,
}) => {
  const { app, email } = await signIn(baseURL as string);
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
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
  });

  // No page leads here until the extension can be installed from the store.
  await app.goto('/network/side-panel');
  await app.getByRole('button', { name: 'Get a code' }).click();
  const code = (await app.getByTestId('pairing-code').innerText()).trim();
  await app.screenshot({ path: 'test-results/panel-connect-page.png', fullPage: true });

  const panel = await context.newPage();
  const elsewhere: string[] = [];
  context.on('request', (request) => {
    const { origin, protocol } = new URL(request.url());
    if (protocol.startsWith('http') && origin !== new URL(baseURL as string).origin) {
      elsewhere.push(request.url());
    }
  });
  await panel.goto(`chrome-extension://${new URL((await worker()).url()).host}/panel.html`);
  await panel.getByLabel('Code').fill('short');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('8 letters and numbers');
  await panel.getByLabel('Code').fill(code.toLowerCase());
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'Open a LinkedIn profile' })).toBeVisible();
  await expect(app.getByTestId('browser-row')).toBeVisible();
  await panel.screenshot({ path: 'test-results/panel-empty.png' });

  await clickIconOn('https://www.linkedin.com/feed/?secret=1');
  await expect(
    panel.getByRole('heading', { name: 'That is not a LinkedIn profile' }),
  ).toBeVisible();

  await clickIconOn('https://www.linkedin.com/in/Meera-Sample/?miniProfileUrn=x');
  await expect(panel.getByRole('heading', { name: 'meera-sample' })).toBeVisible();
  await panel.getByLabel('Name').fill('Meera Sample');
  await panel.screenshot({ path: 'test-results/panel-new-person.png', fullPage: true });
  await panel.getByLabel('Company').fill('Tidewater Pay (fictional)');
  await panel.getByLabel('Job title').fill('Recruiter');
  await panel.getByRole('button', { name: 'Save' }).click();

  await expect(panel.getByRole('heading', { name: 'Meera Sample' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: JOB })).toBeChecked();
  // Only what Matches would show: this company also has jobs that do not fit this person.
  await expect(panel.getByRole('radio', { name: 'Staff Software Engineer' })).toHaveCount(0);
  const message = panel.getByLabel('Your message');
  await expect(message).toHaveValue(/^Hi Meera, .*Senior Product Manager, Checkout/);
  await panel.getByRole('radio', { name: 'A referral' }).check();
  await expect(message).toHaveValue(/open to referring me/);
  await expect(panel.getByRole('radio', { name: 'A referral' })).toBeFocused();
  await panel.screenshot({ path: 'test-results/panel-person.png', fullPage: true });
  await message.fill('Hi Meera, my own words.');
  await panel.getByRole('button', { name: 'Copy the message' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await panel.evaluate(() => navigator.clipboard.readText())).toBe(
    'Hi Meera, my own words.',
  );

  // Their own words survive another choice above, and a second click on the same person.
  await panel.getByRole('radio', { name: 'A short chat' }).check();
  await clickIconOn('https://www.linkedin.com/in/meera-sample?again=1');
  await expect(message).toHaveValue('Hi Meera, my own words.');
  await panel.getByRole('button', { name: 'Write it again' }).click();
  await expect(message).toHaveValue(/^Hi Meera, .*Senior Product Manager, Checkout/);

  // Typing during a request is kept, and a refusal keeps the form.
  await panel.getByRole('radio', { name: 'A referral' }).check();
  await panel.getByRole('button', { name: 'Change' }).click();
  await panel.getByLabel('Company').fill('...');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByRole('alert')).toContainText('Type the company’s name');
  await expect(panel.getByLabel('Company')).toHaveValue('...');
  await panel.getByRole('button', { name: 'Cancel' }).click();

  // Quick changes: a slow answer for the first choice must not land under the second.
  let isFirst = true;
  await panel.route('**/api/panel/v1/message', async (route) => {
    const wait = isFirst ? 1500 : 0;
    isFirst = false;
    await new Promise((done) => setTimeout(done, wait));
    await route.continue();
  });
  await panel.getByRole('radio', { name: 'Group Product Manager, Merchant Growth' }).check();
  await panel.getByRole('radio', { name: 'No particular job' }).check();
  await expect(message).toHaveValue(/^Hi Meera, /);
  await panel.waitForTimeout(2000);
  await expect(message).not.toHaveValue(/Merchant Growth/);
  await panel.unroute('**/api/panel/v1/message');

  // Somebody else and back: found again, and the app lists the one person who was saved.
  await clickIconOn('https://www.linkedin.com/in/somebody-else');
  await expect(panel.getByRole('heading', { name: 'somebody-else' })).toBeVisible();
  await clickIconOn('https://in.linkedin.com/in/meera-sample');
  await expect(message).toHaveValue(/^Hi Meera, /);
  await app.goto('/network');
  await expect(app.getByTestId('connection-row')).toHaveCount(1);
  await expect(app.getByTestId('connection-row')).toContainText('Meera Sample');

  // Removed on the page: the panel asks for a code again and shows nobody.
  await app.goto('/network/side-panel');
  await app.getByRole('button', { name: 'Remove' }).click();
  await app.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(app.getByText('None yet.')).toBeVisible();
  await clickIconOn('https://www.linkedin.com/in/meera-sample');
  await expect(panel.getByRole('heading', { name: 'Connect to Rolish' })).toBeVisible();
  await expect(panel.getByText('Meera Sample')).toHaveCount(0);
  expect(elsewhere).toEqual([]);
});
