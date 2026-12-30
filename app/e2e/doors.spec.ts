import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, openMore, signInAsNew, startPitchFromJobs } from './helpers';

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

test('one pitch takes the shape of each place, and is marked as sent', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'doors'));
  await startPitchFromJobs(page, 'Senior Product Manager, Checkout');
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  await openMore(page, 'Other ways and more');
  await page.getByTestId('doors-link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Send it another way' })).toBeVisible();

  // A change is kept without a button, and can be taken back.
  const note = page.getByRole('textbox', { name: 'Your LinkedIn note' });
  const made = await note.inputValue();
  expect(made.length).toBeLessThanOrEqual(300);
  await note.fill('Hello, this is my own note.');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.reload();
  await expect(note).toHaveValue('Hello, this is my own note.');
  await page.getByRole('button', { name: 'Undo my changes' }).click();
  await expect(note).toHaveValue(made);
  await expectNoSidewaysScroll(page);

  await page.getByRole('tab', { name: /Cover letter/ }).click();
  const [letter] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(letter.suggestedFilename()).toMatch(/Cover letter\.pdf$/);

  await page.getByRole('tab', { name: /Application form/ }).click();
  await page.getByRole('button', { name: /^Open to discuss/ }).click();
  await expect(page.getByRole('textbox', { name: 'What pay do you expect?' })).toHaveValue(
    /^Open to discuss/,
  );
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'I sent the form' }).click();
  await expect(page.getByTestId('door-sent')).toBeVisible();
  await page.goto('/tracker');
  await expect(page.getByTestId('tracker-row')).toContainText('Sent by you');
});
