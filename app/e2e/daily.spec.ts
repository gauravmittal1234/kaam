import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew, startPitchFromJobs } from './helpers';

/** The small daily things: the morning email, rules for emails, and what stays to be done. */

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';

function seedMatchesFor(email: string): void {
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

async function candidate(page: Page, browser: Parameters<typeof signInAsNew>[1], base: string) {
  const email = await signInAsNew(page, browser, base, 'daily');
  seedMatchesFor(email);
}

test('the morning email is asked about once, and is changed in Preferences', async ({
  page,
  browser,
  baseURL,
}) => {
  await candidate(page, browser, baseURL as string);
  await page.goto('/matches');
  const ask = page.getByTestId('picks-ask');
  await expect(ask).toContainText('New jobs in your inbox?');
  await expectNoSidewaysScroll(page);
  await ask.getByRole('button', { name: 'Email me' }).click();
  await expect(ask).toBeHidden();
  await page.goto('/preferences#emails');
  const toggle = page.getByRole('switch', { name: 'Email me new jobs on weekday mornings' });
  await expect(toggle).toBeChecked();
  await expect(page.getByTestId('picks-card')).toContainText('The first can come on');
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText('Morning email off.')).toBeVisible();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  // Asked once: it does not come back.
  await page.goto('/matches');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  await expect(ask).toBeHidden();
});

test('a link to stop the morning email that is not a real one says so', async ({ page }) => {
  await page.goto(`/stop-picks/${'x'.repeat(43)}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop these emails' })).toHaveCount(0);
});

test('rules for emails are kept, followed, and a broken one is shown on the draft', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await candidate(page, browser, baseURL as string);
  await page.goto('/preferences#email-rules');
  const card = page.getByTestId('email-rules');
  const add = async (rule: string) => {
    await card.getByLabel('Add a rule').fill(rule);
    await card.getByRole('button', { name: 'Add', exact: true }).click();
  };
  await card.getByRole('button', { name: 'Never mention my notice period' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(1);
  await add('Never mention checkout');
  await expect(card).toContainText('Rolish looks for “checkout” in every draft');
  await add('Sign off as the King');
  await expect(card.getByRole('alert')).toContainText('Your emails end with your name');
  await card.getByRole('button', { name: /^Sign off as / }).click();
  await expect(card.getByRole('listitem')).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await startPitchFromJobs(page, ROLE);
  const broken = page.getByTestId('broken-rules');
  await expect(broken).toContainText('Never mention checkout', { timeout: 60_000 });
  await expect(broken).not.toContainText('notice period');
  await expectNoSidewaysScroll(page);
  // The rule goes, and so does the note.
  await broken.getByRole('link', { name: 'Change your rules' }).click();
  await card.getByRole('button', { name: 'Remove rule: Never mention checkout' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await page.goBack();
  await page.reload();
  await expect(page.getByTestId('doc-email')).toBeVisible();
  await expect(broken).toBeHidden();
});
