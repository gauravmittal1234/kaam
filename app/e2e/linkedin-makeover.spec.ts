import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from './test';
import { expectNoSidewaysScroll, isPhone, signInAsNew } from './helpers';

function giveProfile(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LLM_ADAPTER: 'fake',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

test('a LinkedIn profile is prepared, copied and ticked off', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'linkedin');

  // Without a profile there is nothing to word: the resume page says how to start.
  await page.goto('/resume/linkedin');
  await expect(page.getByRole('heading', { name: 'Your resume starts here' })).toBeVisible();
  giveProfile(email);
  await page.goto('/resume');
  await page.getByRole('link', { name: 'LinkedIn', exact: true }).click();
  const phone = isPhone(page);
  const preview = page.getByTestId('linkedin-preview');
  const panel = page.getByTestId('linkedin-panel');
  const steps = page.getByRole('navigation', { name: 'Parts of your profile' });

  // It is useful before any AI: a headline is picked and edited, and the profile shows it.
  await expect(panel.getByRole('radio').first()).toBeChecked();
  await panel.getByRole('radio', { name: /Your best result/ }).check();
  const mine = panel.getByLabel('Make it yours');
  await expect(mine).toHaveValue(/\| Cut checkout drop-off from 31% to 22%/);
  if (!phone) await expect(preview).toContainText('| Cut checkout drop-off from 31% to 22%');
  await mine.fill('Payments person');
  if (!phone) await expect(preview).toContainText('Payments person');
  await expect(panel).toContainText('15 of 220');
  await expectNoSidewaysScroll(page);

  // The AI's words replace it. What the profile does not say never arrives.
  await page
    .getByRole('button', { name: phone ? 'Write with AI' : 'Write it better with AI' })
    .click();
  await expect(
    page.getByRole('button', { name: phone ? 'Write again' : 'Write it again' }),
  ).toBeVisible();
  await expect(phone ? panel : preview).toContainText('Payments and checkout for small businesses');
  await expect(panel).not.toContainText('Award');
  await steps.getByRole('button', { name: /^About/ }).click();
  await expect(panel.getByLabel('About', { exact: true })).toHaveValue(/31% to 22%/);
  await expect(panel.getByLabel('About', { exact: true })).not.toHaveValue(/national/);
  // A phone has no room for the picture of the profile beside the words, so they are read there.
  if (phone) {
    await expect(panel.getByLabel('About', { exact: true })).toHaveValue(/40 account managers/);
  } else {
    await preview.getByRole('button', { name: 'see more' }).click();
    await expect(preview).toContainText('40 account managers');
  }

  // What is there today, beside what would be.
  await panel
    .getByRole('button', { name: phone ? 'Compare' : 'Compare with what is there now' })
    .click();
  await panel.getByLabel('Your About text on LinkedIn today').fill('Hard working person.');
  await expect(page.getByTestId('linkedin-versus')).toContainText('No result shows');

  // Copied, ticked, and still ticked later.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await panel.getByRole('button', { name: 'Copy About text' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('31% to 22%');
  // What was typed before is kept by now, so the next answer is about the tick.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.ok(),
  );
  await panel.getByRole('checkbox', { name: /It is on LinkedIn/ }).check();
  await expect(page.getByTestId('linkedin-done')).toHaveText(/^1 of/);
  await saved;
  await page.reload();
  await expect(page.getByTestId('linkedin-done')).toHaveText(/^1 of/);

  await steps.getByRole('button', { name: /^Skills/ }).click();
  await expect(panel).toHaveAccessibleName('Skills');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSidewaysScroll(page);
  await steps.getByRole('button', { name: /^Last checks/ }).click();
  await expect(panel.getByRole('checkbox', { name: /A clear photo/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
