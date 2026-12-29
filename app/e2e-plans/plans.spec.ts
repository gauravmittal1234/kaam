import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { Pool } from 'pg';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  readSignInCode,
  requestCode,
  signInAsNew,
} from '../e2e/helpers';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';

/** One statement against the test database. */
async function query<T extends object>(text: string, values: unknown[]): Promise<T[]> {
  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    return (await pool.query<T>(text, values)).rows;
  } finally {
    await pool.end();
  }
}

/** Use up what is free this month, as five pitches would. */
const useUpFreePitches = (email: string) =>
  query(
    `INSERT INTO plan_uses (user_id, feature, reference, used_at)
     SELECT u.id, 'pitch', 'test:' || n, now()
     FROM users u, generate_series(1, 5) n WHERE u.email = $1`,
    [email],
  );

/** A job they are matched with. */
async function matchedRole(email: string): Promise<number> {
  const [row] = await query<{ role_id: number }>(
    `SELECT m.role_id FROM role_matches m JOIN users u ON u.id = m.user_id
     WHERE u.email = $1 AND m.is_current ORDER BY m.role_id LIMIT 1`,
    [email],
  );
  if (!row) throw new Error('No match was made.');
  return row.role_id;
}

function script(...args: string[]): void {
  execFileSync('npx', ['tsx', ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL,
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

async function openDesk(browser: Browser, baseURL: string): Promise<Page> {
  const email = fictionalEmail('desk');
  script('scripts/staff.ts', 'add', email, 'Desk', 'Sample');
  const page = await (await browser.newContext({ baseURL })).newPage();
  await requestCode(page, email);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  return page;
}

test('a candidate reaches the limit, buys a pass, goes on, and gets the money back', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'plans');
  script('scripts/e2e-seed-matches.ts', email);

  // Free is a plan, and the page says so.
  await page.goto('/account');
  await page.getByRole('link', { name: 'Your plan' }).click();
  await expect(page).toHaveURL(/\/plans$/);
  await expect(page.getByText('5 of 5 free this month.')).toBeVisible();
  await expect(page.getByText('Free is enough')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The need is moved with the keyboard, and the answer and the picture follow.
  const perWeek = page.getByRole('slider', { name: 'Pitches a week' });
  await perWeek.focus();
  for (let i = 0; i < 3; i += 1) await perWeek.press('ArrowRight');
  await expect(page.getByText('The 30-day pass covers it')).toBeVisible();

  // The limit: when there is more, what still works, and no button that would only fail.
  await useUpFreePitches(email);
  const roleId = await matchedRole(email);
  await page.goto(`/pitches/new?role=${roleId}`);
  await expect(page.getByTestId('limit-note')).toContainText('Every pitch you have started');
  await expect(page.getByRole('button', { name: 'Write my pitch' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'See what a pass adds' }).click();

  // Nothing is paid by the first press.
  await page.getByRole('button', { name: /30-day pass/ }).click();
  const dialog = page.getByRole('dialog', { name: '30-day pass' });
  await expect(dialog).toContainText('It does not renew');
  await dialog.getByRole('button', { name: /^Pay ₹999/ }).click();
  await expect(page).toHaveURL(/\/plans\/passes\/\d+/);
  await expect(page.getByText('Your pass is on', { exact: true })).toBeVisible();
  await expect(page.getByTestId('receipt')).toContainText('Nobody was charged');
  await expectNoSidewaysScroll(page);
  const receipt = new URL(page.url()).pathname;
  const passId = receipt.split('/').at(-1);

  // Work goes on where it stopped.
  await page.goto(`/pitches/new?role=${roleId}`);
  await expect(page.getByTestId('left-line')).toHaveText(
    'This uses one. You have 12 pitches left.',
  );
  await expect(page.getByRole('button', { name: 'Write my pitch' })).toBeVisible();

  // Somebody else has no such receipt.
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signInAsNew(other, browser, baseURL as string, 'other');
  expect((await other.goto(receipt))?.status()).toBe(404);

  // The money goes back, by a person.
  await page.goto(receipt);
  await page.getByRole('button', { name: 'Ask for a refund' }).click();
  await expect(page.getByText('A person at Rolish answers by email')).toBeVisible();
  const desk = await openDesk(browser, baseURL as string);
  await desk.goto('/staff/plans');
  const row = desk.getByTestId('staff-pass').filter({ hasText: `P-${passId}` });
  await row.getByRole('button', { name: /Answer/ }).click();
  await desk.getByLabel('Answer', { exact: true }).selectOption('whole');
  await desk.getByRole('button', { name: /Send this answer/ }).click();
  await expect(row).toContainText('₹999 refunded');
  await page.goto('/plans');
  await expect(page.getByText('₹999 given back')).toBeVisible();
  await expect(page.getByText('0 of 5 free this month.')).toBeVisible();
});
