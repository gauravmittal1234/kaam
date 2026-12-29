import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew, startPitchFromJobs } from './helpers';

const ROLE = 'Senior Product Manager, Checkout';

function seedMatchesFor(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: path.resolve(__dirname, '..'),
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

test('a candidate reads the case study, moves through its plan, changes one part and asks for another topic', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  seedMatchesFor(await signInAsNew(page, browser, baseURL as string, 'study'));
  await startPitchFromJobs(page, ROLE);
  const status = page.getByTestId('pitch-status');
  await expect(status).toHaveText('Needs your review', { timeout: 90_000 });
  const card = page.getByTestId('doc-case_study');
  const study = page.getByTestId('case-study-body');
  const openStudy = () =>
    page.getByRole('heading', { name: 'Case study' }).getByRole('button').click();
  await openStudy();

  // The problem, why them, what was weighed, the plan and how it is counted.
  for (const words of [
    'Let a returning customer pay in one tap',
    'More than 12,000 merchants use Tidewater checkout.',
    '31% to 22%',
    'My pick',
    'Weeks 6 to 9',
    'Main measure',
  ])
    await expect(study).toContainText(words);
  await expectNoSidewaysScroll(page);

  // The plan at one week.
  await study.getByRole('slider', { name: 'Move through the weeks' }).fill('6');
  await expect(study.getByTestId('study-week')).toContainText('Under way: Test it fairly.');
  await expect(study.getByTestId('study-week')).toContainText('2 of 4 phases done.');
  await study.getByRole('button', { name: 'Show the whole plan' }).click();
  await expect(study.getByTestId('study-week')).toContainText('Pick a week');

  // One part changes where it stands. The others keep their checks.
  const EDIT = 'Edit “My first week”';
  const MINE = 'Sit beside the support team for a day.';
  await study.getByRole('button', { name: EDIT }).click();
  const form = study.getByTestId('study-part-form');
  await expect(form.getByLabel('Headline')).toBeFocused();
  await form.getByRole('button', { name: 'Add a line' }).click();
  await form.getByRole('textbox').last().fill(MINE);
  await expect(page.getByTestId('send-to')).toBeDisabled();
  // Kept in this browser until it is saved.
  await page.reload();
  await expect(form.getByRole('textbox').last()).toHaveValue(MINE);
  await expect(form.getByTestId('unsaved-back')).toBeVisible();
  await form.getByRole('button', { name: 'Save this part' }).click();
  await expect(form).toHaveCount(0);
  await expect(study).toContainText(MINE);
  await expect(study.locator('[data-state="not_checked"]')).toHaveCount(1);
  await expect(study.getByRole('button', { name: EDIT })).toBeFocused();
  await expect(card).toContainText('Edited by you · 1 not checked');

  // Another topic: said what it costs, then written, with the old words kept.
  const topics = card.getByTestId('study-topics');
  await topics.getByText('Two others you could choose').click();
  await topics.getByRole('button', { name: 'Write it about this instead' }).first().click();
  await expect(topics).toContainText('one of your 10 drafts a day');
  await expectNoSidewaysScroll(page);
  await topics.getByRole('button', { name: 'Write it', exact: true }).click();
  await expect(page.getByTestId('pitch-progress')).toBeVisible();
  await expect(status).toHaveText('Needs your review', { timeout: 90_000 });
  // It is still open, with the new words.
  await expect(card.getByText(/Version history \(3\)/)).toBeVisible();
});
