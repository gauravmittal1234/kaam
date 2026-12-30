import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '../e2e/test';
import { Pool } from 'pg';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  isPhone,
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
  await expect(page.getByTestId('meter-pitch')).toContainText('5 of 5 left');
  // A phone leaves the empty list out: the plan itself says Free.
  if (isPhone(page)) await expect(page.getByText('Free', { exact: true }).first()).toBeVisible();
  else await expect(page.getByText('You have paid nothing.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page
    .getByRole('link', { name: isPhone(page) ? 'See passes' : 'See what a pass adds' })
    .click();
  await expect(page.getByText('Free is enough')).toBeVisible();
  await page.getByLabel('Pitches in a week').fill('4');
  await expect(page.getByTestId('planner-answer')).toContainText('₹999, in week 2');
  await page.getByText('4 more answers').click();
  await page.getByText('What happens when it ends?').click();
  await expect(page.getByText('Everything you made stays yours')).toBeVisible();
  // Nothing about the founding offer is said to anybody while it is off.
  await expect(page.getByText(/founding/i)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // The need is moved with the keyboard too, and the answer follows.
  const perWeek = page.getByRole('slider', { name: 'Pitches in a week' });
  for (let i = 0; i < 3; i += 1) await perWeek.press('ArrowLeft');
  await expect(perWeek).toHaveValue('1');
  await expect(page.getByTestId('planner-answer')).toContainText('Free is enough');

  // The limit: when there is more, what still works, and no button that would only fail.
  await useUpFreePitches(email);
  const roleId = await matchedRole(email);
  await page.goto(`/pitches/new?role=${roleId}`);
  await expect(page.getByTestId('limit-note')).toContainText('Every pitch you have started');
  await expect(page.getByRole('button', { name: 'Write my pitch' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await expect(page.getByTestId('limit-note')).toContainText('If you do nothing');
  await expect(page.getByTestId('limit-note')).toContainText('₹999 once');
  // Their own AI is counted too without a pass, and nobody is asked who should write.
  await expect(page.getByTestId('limit-note')).toContainText('With a pass it is not');
  await expect(page.getByRole('radio', { name: /^My own AI/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'See the plans' }).click();

  // Nothing is paid by the first press.
  await page.getByRole('button', { name: /30-day pass/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Check it before you pay' });
  await expect(dialog).toContainText('It never renews');
  await expect(dialog).toContainText('refunded in full if you ask within 7 days');
  await dialog.getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: /30-day pass/ }).click();
  await dialog.getByRole('button', { name: /^Pay ₹999/ }).click();
  await expect(page).toHaveURL(/\/plans\/passes\/\d+/);
  await expect(page.getByText('Your pass is on', { exact: true })).toBeVisible();
  await expect(page.getByTestId('receipt')).toContainText('Nobody was charged');
  await expectNoSidewaysScroll(page);
  const receipt = new URL(page.url()).pathname;
  const passId = receipt.split('/').at(-1);

  // Work goes on where it stopped.
  await page.getByRole('link', { name: 'Go on with your pitch' }).click();
  await expect(page).toHaveURL(new RegExp(`/pitches/new\\?role=${roleId}$`));
  await expect(page.getByTestId('pass-line')).toContainText('12 pitches left from your pass.');
  await expect(page.getByRole('button', { name: 'Write my pitch' })).toBeVisible();

  // Somebody else has no such receipt.
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signInAsNew(other, browser, baseURL as string, 'other');
  expect((await other.goto(receipt))?.status()).toBe(404);

  // The money goes back, by a person.
  // The same pass again on the same day is asked about first.
  await page.goto('/plans/choose');
  await page.getByRole('button', { name: /30-day pass/ }).click();
  await expect(dialog).toContainText('This is a second one');
  await dialog.getByRole('button', { name: 'Not now' }).click();

  await page.goto(receipt);
  await page.getByRole('button', { name: 'Ask for a refund' }).click();
  await expect(page.getByText('A person at Rolish answers by email')).toBeVisible();
  await page.goto('/plans');
  await expect(page.getByTestId('refund-waiting')).toBeVisible();
  const desk = await openDesk(browser, baseURL as string);
  await desk.goto('/staff/plans');
  const row = desk.getByTestId('staff-pass').filter({ hasText: `P-${passId}` });
  await row.getByRole('button', { name: /Answer/ }).click();
  await desk.getByLabel('Answer', { exact: true }).selectOption('whole');
  await desk.getByRole('button', { name: /Send this answer/ }).click();
  await expect(row).toContainText('₹999 refunded');
  await page.goto('/plans');
  await expect(page.getByText('₹999 given back')).toBeVisible();
  await expect(page.getByTestId('meter-pitch')).toContainText('0 of 5 left');
});

test('with a pass used to the last pitch, their own AI still writes one, and every page says so', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'ownpass');
  script('scripts/e2e-seed-matches.ts', email);
  const roleId = await matchedRole(email);
  const ownAi = page.getByRole('radio', { name: /^My own AI/ });

  await page.goto('/preferences');
  if (isPhone(page)) await page.getByRole('button', { name: /^Who writes/ }).click();
  await expect(page.getByTestId('writer-setting')).toContainText(
    'Uses one of your pitches. With a pass it does not.',
  );
  await page.goto('/plans/choose');
  await expect(page.getByTestId('candidate-30')).toContainText(
    'Pitches your own AI writes are not counted while it is on.',
  );
  await page.getByText(/more answers/).click();
  await page.getByText('What uses one up?').click();
  await expect(page.getByText(/not while you have a pass/)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await useUpFreePitches(email);
  await query(
    `WITH pass AS (
       INSERT INTO plan_passes (user_id, plan, days, price_paise, extras, is_live, status,
         charge_id, starts_at, ends_at, paid_at, payment_started_at)
       SELECT id, 'candidate-30', 30, 99900, '{"pitch": 12}', false, 'active', 'pay_own_' || id,
         now() - interval '1 day', now() + interval '29 days', now(), now()
       FROM users WHERE email = $1 RETURNING id, user_id)
     INSERT INTO plan_uses (user_id, feature, reference, pass_id, used_at)
     SELECT user_id, 'pitch', 'pass:' || n, id, now() FROM pass, generate_series(1, 12) n`,
    [email],
  );
  await page.goto(`/pitches/new?role=${roleId}`);
  await expect(page.getByTestId('limit-note')).toContainText(
    'Your own AI can still write this one: that is not counted.',
  );
  await expect(page.getByRole('radio', { name: /^Rolish/ })).toBeDisabled();
  await expect(ownAi).toBeChecked();
  await expect(page.getByText('Does not use up your pitches while you have a pass.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Get it ready for my AI' }).click();
  await expect(page.getByRole('heading', { name: 'Ready for your AI to write' })).toBeVisible({
    timeout: 90_000,
  });
  // Rolish writing it would use one, and there is none.
  await expect(page.getByRole('button', { name: 'Let Rolish write it instead' })).toHaveCount(0);
  await page.goto('/plans');
  await expect(page.getByTestId('meter-pitch')).toContainText('0 of 17 left');
});

/** Somebody of a company Rolish has reviewed, with their work email checked. */
async function hiringAtReviewed(page: Page, browser: Browser, baseURL: string, label: string) {
  const email = await signInAsNew(page, browser, baseURL, label, 'hiring');
  const name = `Lantern ${email.split('@')[0]} (fictional)`.slice(0, 100);
  await query(
    `WITH c AS (INSERT INTO companies (name, reviewed_at) VALUES ($2, now()) RETURNING id)
     UPDATE users SET company_id = c.id, is_work_email_verified = true FROM c WHERE email = $1`,
    [email, name],
  );
  return { email, name };
}

const isOffered = process.env.E2E_FOUNDING_OFFER === 'yes';

test('a team buys a pass from the limit, and hears of no founding offer', async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(isOffered, 'The founding offer is on in this run.');
  test.setTimeout(180_000);
  const { email } = await hiringAtReviewed(page, browser, baseURL as string, 'team');
  await page.goto('/hiring/roles/new');
  await expect(page.getByTestId('pass-line')).toContainText('5 of 5 new roles left');
  for (const path of ['/hiring/plans', '/hiring/plans/choose']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/founding|places left/i)).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }
  await query(
    `INSERT INTO plan_uses (company_id, feature, reference, used_at)
     SELECT u.company_id, 'role_post', 'test:' || n, now()
     FROM users u, generate_series(1, 5) n WHERE u.email = $1`,
    [email],
  );
  await page.goto('/hiring/roles/new');
  await expect(page.getByTestId('limit-note')).toContainText('₹2,999 once');
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'See the plans' }).click();
  // A phone shows one plan at a time.
  await expect(page.getByTestId('plans')).toBeVisible();
  const ninety = page.getByRole('button', { name: '90 days ₹7,499' });
  if (await ninety.isVisible()) await ninety.click();
  await page.getByRole('button', { name: /90-day team pass/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Pay ₹7,499/ })
    .click();
  await expect(page.getByText('Your pass is on', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Go on with your role' }).click();
  await expect(page.getByTestId('pass-line')).toContainText('45 new roles left from your pass.');

  // Five days before the end it is said here too, and what happens if they do nothing.
  await query(
    `UPDATE plan_passes SET ends_at = now() + interval '3 days'
     WHERE company_id = (SELECT company_id FROM users WHERE email = $1)`,
    [email],
  );
  await page.goto('/hiring/plans');
  await expect(page.getByTestId('pass-ending')).toContainText('nothing is charged');
  await query(
    `UPDATE plan_passes SET ends_at = now() - interval '1 hour'
     WHERE company_id = (SELECT company_id FROM users WHERE email = $1)`,
    [email],
  );
  await page.reload();
  await expect(page.getByTestId('pass-card')).toContainText('What you made with it is yours');
});

test('a company takes a founding place, chooses about its name, and staff end it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(!isOffered, 'The founding offer is off, as it is by default.');
  test.setTimeout(180_000);
  const { name } = await hiringAtReviewed(page, browser, baseURL as string, 'founding');
  await page.goto('/hiring/plans');
  const offer = page.getByTestId('founding-offer');
  await expect(offer).toContainText('Every applicant gets an answer within 5 working days.');
  await expect(offer.getByRole('checkbox')).not.toBeChecked();
  await expectNoSidewaysScroll(page);
  await offer.getByRole('button', { name: /Start free/ }).click();
  const mine = page.getByTestId('founding-mine');
  await expect(mine).toContainText('Rolish does not name your company.');
  await mine.getByRole('button', { name: 'Allow it' }).click();
  await expect(mine).toContainText('Rolish may name your company');
  await mine.getByRole('button', { name: 'Take that back' }).click();
  await expect(mine).toContainText('Rolish does not name your company.');
  await expect(page.getByTestId('meter-role_post')).toContainText('95 of 95 left');
  await expectNoSidewaysScroll(page);

  const desk = await openDesk(browser, baseURL as string);
  await desk.goto('/staff/plans');
  const row = desk.getByTestId('founding-company').filter({ hasText: name });
  await expect(row).toContainText('None due yet');
  await row.getByRole('button', { name: /^End…/ }).click();
  await desk.getByLabel('Reason', { exact: true }).selectOption('company_asked');
  await desk.getByRole('button', { name: /End it today/ }).click();
  await expect(row).toContainText('the company asked');
  await page.reload();
  await expect(mine).toContainText('Nothing was charged');
});
