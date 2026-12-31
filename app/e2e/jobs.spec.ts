import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from './test';
import {
  closePostedRoles,
  expectNoSidewaysScroll,
  isPhone,
  openMore,
  signInAsNew,
} from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

// This file counts open roles: one left open by a test that stopped halfway must not count.
test.beforeEach(() => closePostedRoles());

test('a candidate searches every job, keeps the search, follows a company and tries another market', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'every-job');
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

  // All jobs: words, then a filter, both in the address and each with a way off.
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  const box = page.getByRole('combobox', { name: 'Search all jobs' });
  await box.fill('product manager');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/jobs\?q=product\+manager/);
  // Every group is in one drawer, and nothing changes before its button is pressed.
  await page.getByRole('button', { name: /^All filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'All filters' });
  await sheet.getByRole('checkbox', { name: /^Pay is stated/ }).click();
  await expect(page).not.toHaveURL(/pay=stated/);
  await sheet.getByRole('button', { name: /^Show \d+ jobs?$/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/pay=stated/);
  if (isPhone(page)) {
    const on = page.getByRole('list', { name: 'Filters that are on' });
    await expect(on.getByRole('listitem').filter({ hasText: /stated/i })).toBeVisible();
  } else {
    // Its own pill says it. A panel is left without a change, and the keyboard is back on the pill.
    await expect(page.getByRole('button', { name: 'Pay: Pay is stated' })).toBeVisible();
    const place = page.getByRole('button', { name: 'Place', exact: true });
    await place.click();
    const panel = page.getByRole('dialog', { name: 'Place' });
    await panel.getByRole('searchbox', { name: 'Find a city or a country' }).fill('beng');
    await expect(panel.getByRole('checkbox', { name: /^India/ })).toHaveCount(0);
    // A press of the mouse, as a person makes it. `click()` may scroll the page first, and the
    // row of filters goes away with the page.
    const city = panel.getByRole('checkbox', { name: /^Bengaluru/ });
    const at = (await city.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await expect(city).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(place).toBeFocused();
    await expect(page).not.toHaveURL(/city=/);
  }
  await expectNoSidewaysScroll(page);

  // Kept, and there again under its name. No email unless it is asked for.
  await page.getByRole('button', { name: 'Save search' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Product, paid');
  await dialog.getByRole('button', { name: 'Save search' }).click();
  // With room they are behind one button, with how many jobs are new.
  const mine = page.getByRole('button', { name: /^Saved searches/ });
  if ((page.viewportSize()?.width ?? 0) > 960) await mine.click();
  const kept = page.getByRole('region', { name: 'Saved searches' });
  await expect(kept.getByRole('link', { name: /Product, paid/ })).toBeVisible();

  // A company from the directory: followed, and its page lists its jobs.
  await page.getByRole('link', { name: 'Companies', exact: true }).click();
  await expect(page).toHaveURL(/\/companies$/);
  await page.getByRole('searchbox', { name: 'Find a company' }).fill('tidewater');
  await page.getByRole('link', { name: 'Tidewater Pay', exact: true }).click();
  await expect(page).toHaveURL(/\/companies\/\d+$/);
  await page.getByRole('button', { name: /^Follow/ }).click();
  await expect(page.getByRole('button', { name: /^Following/ })).toBeVisible();
  const job = page.getByTestId('company-job').first();
  await expect(job).toBeVisible();
  const jobAddress = await job.getByRole('link').first().getAttribute('href');
  await expectNoSidewaysScroll(page);

  // The market: another city is tried, held in the address and taken back. Pay never is in it.
  await page.goto('/market');
  await expect(page.getByText(/open jobs? fits?$/)).toBeVisible();
  await openMore(page, 'Change');
  await page.getByRole('button', { name: 'place', exact: true }).click();
  await page.getByRole('combobox', { name: 'A city or a country' }).fill('mumb');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/city=Mumbai/);
  expect(page.url()).not.toMatch(/pay|\d{6}/i);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Back to mine' }).click();
  await expect(page).toHaveURL(/\/market$/);

  // Somebody without a profile reads the same job. It says what a profile would add, and no fit.
  const other = await browser.newContext({ baseURL: baseURL! });
  const theirs = await other.newPage();
  await signInAsNew(theirs, browser, baseURL!, 'no-profile');
  await theirs.goto(jobAddress!);
  await expect(theirs.getByRole('link', { name: 'Confirm your profile' })).toBeVisible();
  await expect(theirs.getByText(/(Strong|Good|Partial) fit/)).toHaveCount(0);
  await other.close();
});
