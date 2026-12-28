import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  readSignInCode,
  requestCode,
  signInAsNew,
} from './helpers';

/** What someone with the database's password runs, against the test database. */
function script(...args: string[]): string {
  return execFileSync('npx', ['tsx', ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    encoding: 'utf8',
    timeout: 60_000,
  });
}

/** A word of letters only, new for each run. */
const freshWord = () =>
  Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join(
    '',
  );

async function signInAsStaff(page: Page, browser: Browser, baseURL: string): Promise<string> {
  const email = fictionalEmail('desk');
  script('scripts/staff.ts', 'add', email, 'Desk', 'Sample');
  await requestCode(page, email);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  return email;
}

const PAGES = [
  '/staff',
  '/staff/companies',
  '/staff/companies/100',
  '/staff/groups',
  '/staff/groups/100',
  '/staff/insiders',
  '/staff/insiders/sessions/100',
  '/staff/waitlist',
  '/staff/answers',
  '/staff/log',
  '/staff/pages',
];

/** The desk must look exactly like an address that does not exist. */
async function expectNoDesk(page: Page): Promise<void> {
  await page.goto('/no-such-page');
  // The page repeats the address that was typed; everything else must be the same.
  const unknown = await page.locator('body').innerText();
  expect(unknown).toContain('/no-such-page.');
  for (const address of PAGES) {
    const response = await page.goto(address);
    expect(response?.status(), address).toBe(404);
    expect(await page.locator('body').innerText(), address).toBe(
      unknown.replace('/no-such-page.', `${address}.`),
    );
  }
  expect((await page.request.post('/staff/waitlist/export')).status()).toBe(404);
}

test('the desk does not exist for anyone else, and ends at once for a removed person', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await expectNoDesk(page);
  await signInAsNew(page, browser, baseURL as string, 'not.staff');
  await expectNoDesk(page);
  await page.context().clearCookies();
  await signInAsNew(page, browser, baseURL as string, 'not.staff', 'hiring');
  await expectNoDesk(page);
  await page.context().clearCookies();

  const email = await signInAsStaff(page, browser, baseURL as string);
  await expect(page.getByRole('heading', { level: 1, name: 'Staff desk' })).toBeVisible();
  // A staff person is not a candidate: the candidate's pages send them to sign in.
  await page.goto('/home');
  await expect(page).not.toHaveURL(/\/home$/);
  script('scripts/staff.ts', 'remove', email);
  await expectNoDesk(page);
});

test('staff work through every queue, and each decision is on the record', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const word = freshWord();
  const made = JSON.parse(script('scripts/e2e-staff.ts', word)) as {
    reportId: number;
    companyId: number;
    sessionId: number;
  };
  await signInAsStaff(page, browser, baseURL as string);
  await expect(page.getByTestId('queue-group_reports')).toContainText('overdue');
  await expectNoSidewaysScroll(page);

  // A company, by keyboard alone.
  await page.goto('/staff/companies');
  const company = page.getByTestId('company-to-review').filter({ hasText: word });
  await expect(company).toContainText(`${word}.example`);
  await expectNoSidewaysScroll(page);
  await company.getByRole('button', { name: /^Approve/ }).focus();
  await page.keyboard.press('Enter');
  await expect(company).toHaveCount(0);

  // Take it back: a hold, with a reason, from the company's own page. Then lift it.
  await page.goto(`/staff/companies/${made.companyId}`);
  await expect(page.getByText('Reviewed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Yes, put it on hold/ })).toBeHidden();
  await page.getByRole('button', { name: /^Put on hold…/ }).click();
  const hold = page.getByRole('alertdialog', { name: /on hold\?$/ });
  await expect(hold).toContainText('Its team stops seeing applications and messages at once.');
  await hold.getByLabel('Reason').selectOption('identity');
  await expectNoSidewaysScroll(page);
  await hold.getByRole('button', { name: /^Yes, put it on hold/ }).click();
  await expect(page.getByText('On hold', { exact: true })).toBeVisible();
  // Found again by its name.
  await page.goto('/staff/companies');
  await page.getByRole('searchbox', { name: 'Find a company by name' }).fill(`harbour ${word}`);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('company-found').filter({ hasText: word })).toContainText(
    'On hold',
  );
  await page.goto('/staff/companies?show=hold');
  const onHold = page.getByTestId('company-held').filter({ hasText: word });
  await expect(onHold).toContainText('It may not be who it says it is');
  await expectNoSidewaysScroll(page);
  await onHold.getByRole('button', { name: /^Lift the hold/ }).click();
  await expect(onHold).toHaveCount(0);

  // A group report whose first clock has run out.
  await page.goto('/staff/groups');
  const row = page.getByTestId('group-report-row').filter({
    has: page.getByRole('link', { name: `Report ${made.reportId}`, exact: true }),
  });
  await expect(row).toContainText(/overdue/i);
  // The list does not show what was said.
  await expect(page.locator('body')).not.toContainText(`words ${word}`);
  await expectNoSidewaysScroll(page);
  await row.getByRole('button', { name: /^Acknowledge/ }).click();
  await expect(row.getByText('Acknowledged', { exact: true })).toBeVisible();
  await row.getByRole('link').click();
  await expect(page.getByTestId('reported-words')).toContainText(`words ${word}`);
  await expectNoSidewaysScroll(page);
  // Nothing irreversible on the first press.
  await expect(page.getByRole('button', { name: /^Yes, take it down/ })).toBeHidden();
  await page.getByRole('button', { name: /^Take down the post…/ }).click();
  const takeDown = page.getByRole('alertdialog', { name: 'Take down this post?' });
  await expect(takeDown).toContainText('cannot be put back');
  await takeDown.getByLabel('Reason').selectOption({ index: 1 });
  await takeDown.getByRole('button', { name: /^Yes, take it down/ }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /taken down/i })
      .first(),
  ).toBeVisible();

  // An insider report: settle the session, then close it.
  await page.goto('/staff/insiders');
  const report = page.getByTestId('insider-report').filter({ hasText: word });
  await expect(report).toContainText(`details ${word}`);
  // By name, never by number.
  await expect(report).toContainText('Reported by');
  await expect(report).not.toContainText(/person \d/i);
  await expectNoSidewaysScroll(page);
  await report.getByRole('link', { name: `Session ${made.sessionId}` }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: `Session ${made.sessionId}` }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: /^Settle…/ }).click();
  const settle = page.getByRole('alertdialog');
  await expect(settle).toContainText('What happened cannot be changed afterwards');
  await settle.getByLabel('What happened').selectOption({ index: 1 });
  await settle.getByRole('button', { name: /^Yes, settle it/ }).click();
  await expect(page.getByTestId('settled')).toBeVisible();
  await page.goto('/staff/insiders');
  await report.getByRole('button', { name: /^Close the report…/ }).click();
  const close = page.getByRole('alertdialog', { name: /^Close report/ });
  await close.getByLabel('How it ended').selectOption('action_taken');
  await close.getByRole('button', { name: /^Close it/ }).click();
  await expect(report).toHaveCount(0);

  await page.goto('/staff/log');
  const log = page.getByTestId('staff-action');
  for (const about of [made.companyId, made.reportId, made.sessionId]) {
    await expect(log.filter({ hasText: String(about) }).first()).toContainText('Desk Sample');
  }
  await expect(page.locator('body')).not.toContainText(word);
  // It is searched by what was done, or by the number of a record.
  await page.getByRole('searchbox', { name: 'Find by words or a number' }).fill('settled');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/find=settled/);
  await expect(log.first()).toContainText('settled insider session');
  await expectNoSidewaysScroll(page);
});
