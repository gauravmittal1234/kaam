import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, openRole, signInAsNew } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

function seedMatches(email: string): void {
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
}

test('a page for one job is made, changed, published, read and taken down', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'fit'));
  await page.goto('/matches');
  await openRole(page, 'Senior Product Manager, Checkout');
  await page
    .getByRole('button', { name: /^More for / })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole('button', { name: 'Your page for this job' }).click();
  await expect(page).toHaveURL(/\/job-pages\/\d+$/, { timeout: 30_000 });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your page for this job' }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Say of the first thing they ask for that it is not there yet, in their own words.
  const change = page.getByRole('button', { name: 'Change it' });
  if (await change.isVisible()) await change.click();
  await page.locator('li > button[aria-expanded]').first().click();
  await page.getByRole('group', { name: 'Your answer' }).getByText('Not yet').click();
  await page.getByLabel('What you have instead (optional)').fill('I have done something close.');
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const address = await page.getByTestId('fit-link').locator('p').first().innerText();
  expect(address).toMatch(/\/for\/[A-Za-z0-9_-]{43}$/);
  const at = new URL(address.trim()).pathname;

  // Somebody else, who is not signed in.
  const guest = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  const answer = await guest.goto(`${baseURL}${at}`);
  expect(answer?.headers()['x-robots-tag']).toContain('noindex');
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(guest.getByRole('heading', { level: 1 })).toContainText('Senior Product Manager');
  await expect(guest.getByText('I have done something close.')).toBeVisible();
  await expectNoSidewaysScroll(guest);

  // A place lights up what it answers, and Escape lets go.
  const place = guest.locator('[data-place] button').first();
  await place.focus();
  await guest.keyboard.press('Enter');
  await expect(place).toHaveAttribute('aria-pressed', 'true');
  await expect(guest.locator('[data-ask][data-state="lit"]').first()).toBeVisible();
  await guest.keyboard.press('Escape');
  await expect(place).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Take down' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take it down' }).click();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  expect((await guest.goto(`${baseURL}${at}`))?.status()).toBe(404);

  await page.goto('/job-pages');
  await expect(page.getByText('Not public')).toBeVisible();
});
