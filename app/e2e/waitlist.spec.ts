import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SITE_URL } from '../playwright.config';
import { expectNoSidewaysScroll, fictionalEmail, readSignInCode, requestCode } from './helpers';

/** The whole way from the public website, on its own origin, to the list and off it again. */

/** The website asks Google for its fonts. The tests contact nobody. */
test.beforeEach(async ({ context }) => {
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
});

/** The links in the newest email to this address, once there are at least `count` emails. */
async function mailTo(browser: Browser, baseURL: string, email: string, count = 1) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    const mails = page.locator(`[data-testid="dev-mail"][data-to="${email}"]`);
    await expect(async () => {
      await page.goto('/dev/mailbox');
      expect(await mails.count()).toBeGreaterThanOrEqual(count);
    }).toPass({ timeout: 30_000 });
    const text = await mails.first().getByTestId('dev-mail-body').innerText();
    const link = (what: string) =>
      new RegExp(`https?://\\S+/waitlist/${what}/[\\w-]{43}`).exec(text)?.[0] ?? '';
    return { text, confirm: link('confirm'), leave: link('leave') };
  } finally {
    await context.close();
  }
}

async function fillForm(page: Page, email: string): Promise<void> {
  await page.getByLabel('Full name').fill('Asha Sample');
  await page.getByLabel('Email').fill(email);
  await page.locator('#role').fill('Product Manager');
  await page.getByRole('checkbox').check();
}

test('join from the website, confirm by a press, and leave from the website', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const base = baseURL as string;
  const email = fictionalEmail('wait');
  await page.goto(`${SITE_URL}/start.html`);
  await expectNoSidewaysScroll(page);
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await expect(page.getByText('A lawyer has not reviewed it yet')).toBeVisible();

  // Nothing is sent until the form is right.
  await page.getByRole('button', { name: 'Join early access' }).click();
  await expect(page.getByText('Enter your name.')).toBeVisible();
  await expect(page.getByText('Tick the box to join.')).toBeVisible();

  await fillForm(page, email);
  await page.getByRole('button', { name: 'Join early access' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeFocused();
  await expect(page.locator('#sentTo')).toHaveText(email);
  await expect(page.locator('body')).not.toContainText('You are on the list');
  await expect(page.locator('#again')).toBeDisabled();
  await expectNoSidewaysScroll(page);

  const { confirm, leave } = await mailTo(browser, base, email);
  // What a mail scanner does. It confirms nothing and deletes nothing.
  for (const link of [confirm, leave, confirm, leave]) {
    expect((await page.request.get(link)).status()).toBe(200);
  }
  const response = await page.goto(confirm);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.getByRole('heading', { name: 'Confirm your place' })).toBeVisible();
  // Whoever owns the address sees what they are about to confirm.
  await expect(page.locator('dl')).toContainText('Asha Sample');
  await expect(page.locator('dl')).toContainText('Product Manager');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Confirm my place' }).click();
  await expect(page.getByRole('heading', { name: 'You are on the list' })).toBeVisible();
  await page.goto(confirm);
  await expect(page.getByRole('heading', { name: 'You are on the list' })).toBeVisible();

  // Leaving starts on the website too.
  await page.goto(`${SITE_URL}/start.html`);
  await page.getByRole('link', { name: 'Leave the list' }).click();
  await expect(page.getByRole('heading', { name: 'Leave the list.' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  // One address gets one email a minute; the link in the first email works as well.
  await page.goto(leave);
  await page.getByRole('button', { name: 'Leave and delete my details' }).click();
  await expect(page.getByRole('heading', { name: 'You have left the list' })).toBeVisible();
  for (const [link, says] of [
    [leave, 'There is nothing to delete'],
    [confirm, 'This link does not work any more'],
  ] as const) {
    await page.goto(link);
    await expect(page.getByRole('heading', { name: says })).toBeVisible();
    await expect(page.getByRole('button', { name: /confirm|delete/i })).toHaveCount(0);
  }
});

test('the leave page answers alike for an address nobody gave', async ({ page }) => {
  await page.goto(`${SITE_URL}/leave.html`);
  await page.getByLabel('Email').fill(fictionalEmail('nobody'));
  await page.getByRole('button', { name: 'Send me the link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await expect(page.locator('#sent')).toContainText('is on the list, a link is on its way');
});

test('the form says so when it is sending, when it is refused and when the app is away', async ({
  page,
}) => {
  await page.goto(`${SITE_URL}/start.html?as=hiring`);
  await expect(page.getByLabel('Hiring')).toBeChecked();
  await fillForm(page, fictionalEmail('trouble'));
  const button = page.locator('#joinB');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/waitlist', async (route) => {
    await held;
    await route.abort();
  });
  await button.click();
  await expect(button).toHaveText('Sending…');
  release();
  await expect(page.getByRole('alert')).toContainText('could not reach Rolish');
  await expect(button).toHaveText('Request hiring access');
  await page.unroute('**/api/waitlist');

  // A page left open while the notice changed: the app refuses what the person did not read.
  await page.locator('input[name=notice]').evaluate((input: HTMLInputElement) => {
    input.value = 'draft-2020-01-01.000000000000';
  });
  await button.click();
  await expect(page.getByRole('alert')).toContainText('out of date');
  await expect(page.locator('#sent')).toBeHidden();
});

test('a page on another origin cannot use the form', async ({ page, baseURL }) => {
  // The app's own pages are another origin than the website.
  await page.goto(`${baseURL}/sign-in`);
  const seen = await page.evaluate(async (address) => {
    const answer = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return answer.status;
  }, `${baseURL}/api/waitlist`);
  expect(seen).toBe(403);
  const evil = await page.request.fetch(`${baseURL}/api/waitlist`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
  });
  expect(evil.headers()['access-control-allow-origin']).toBeUndefined();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('joining, confirming and leaving still work', async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    const email = fictionalEmail('plain');
    await page.goto(`${SITE_URL}/start.html`);
    await fillForm(page, email);
    await page.getByRole('button', { name: 'Join early access' }).click();
    await expect(page).toHaveURL(/\/waitlist\/sent$/);
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    const { confirm, leave } = await mailTo(browser, baseURL as string, email);
    await page.goto(confirm);
    await page.getByRole('button', { name: 'Confirm my place' }).click();
    await expect(page.getByRole('heading', { name: 'You are on the list' })).toBeVisible();
    await page.goto(leave);
    await page.getByRole('button', { name: 'Leave and delete my details' }).click();
    await expect(page.getByRole('heading', { name: 'You have left the list' })).toBeVisible();
  });
});

test('staff see the entry, export those who confirmed, and delete by address', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const email = fictionalEmail('exported');
  await page.goto(`${SITE_URL}/start.html`);
  await fillForm(page, email);
  await page.getByRole('button', { name: 'Join early access' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  const { confirm } = await mailTo(browser, baseURL as string, email);
  await page.goto(confirm);
  await page.getByRole('button', { name: 'Confirm my place' }).click();
  await expect(page.getByRole('heading', { name: 'You are on the list' })).toBeVisible();

  const staff = fictionalEmail('desk');
  execFileSync('npx', ['tsx', 'scripts/staff.ts', 'add', staff, 'Desk Sample'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LOG_LEVEL: 'error',
    },
    timeout: 60_000,
  });
  await requestCode(page, staff);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL as string, staff));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto('/staff/waitlist');
  const entry = page.getByTestId('waitlist-entry').filter({ hasText: email });
  await expect(entry.getByText('Confirmed', { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export confirmed' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^waitlist-[\d-]+\.csv$/);
  await page.getByText('Delete by address…').click();
  const form = page.locator('details[open]');
  await form.getByLabel('Email').fill(email);
  await form.getByRole('button', { name: /^Yes, delete it/ }).click();
  await expect(entry).toHaveCount(0);
  expect(page.url()).not.toContain('@');
});
