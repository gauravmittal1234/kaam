import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

function giveWeakResume(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-weak-resume.ts', email], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

const finding = (page: Page) => page.getByTestId('review-finding');
const done = (page: Page) => page.getByTestId('review-done');

/** Go through the list until this check is the one on screen. */
async function reach(page: Page, check: string): Promise<void> {
  await expect(async () => {
    if ((await finding(page).getAttribute('data-check')) === check) return;
    await finding(page).getByRole('button', { name: 'Next' }).click();
    expect(await finding(page).getAttribute('data-check')).toBe(check);
  }).toPass({ intervals: [50], timeout: 20_000 });
}

test('a resume is improved one line at a time', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL!, 'review');
  giveWeakResume(email);
  await page.goto('/resume');
  await page.getByTestId('review-entry').click();
  await expect(page).toHaveURL(/\/resume\/review$/);
  await expectNoSidewaysScroll(page);

  // Nobody can reach them yet, so that comes first. Their own address is one press.
  await expect(finding(page)).toContainText('Add your email and phone');
  await finding(page)
    .getByRole('button', { name: `Use ${email}` })
    .click();
  await finding(page).getByRole('button', { name: 'Put it on my resume' }).click();
  await expect(done(page)).toContainText('It is on your resume.');

  // A number is missing: no figure is suggested, and nothing is saved without one.
  await reach(page, 'no-number');
  await expect(finding(page)).toContainText('Improved conversion by rebuilding the signup form');
  const blanks = finding(page).getByTestId('review-sentence').getByRole('textbox');
  await expect(blanks).toHaveCount(2);
  await expect(blanks.first()).toHaveValue('');
  await finding(page).getByRole('button', { name: 'Put it on my resume' }).click();
  await expect(finding(page).getByRole('alert')).toBeVisible();
  await expect(blanks.first()).toBeFocused();

  // Another way to say it, the figure typed, and the resume shows it before it is saved.
  await finding(page).getByRole('radio', { name: 'By percent', exact: true }).check();
  await expect(blanks).toHaveCount(1);
  await blanks.fill('12');
  const line = 'Improved conversion 12% by rebuilding the signup form';
  // On a phone the resume is behind a button, so its words are read without looking.
  await expect(page.getByTestId('review-sheet').first()).toContainText(line);
  await blanks.press('Enter');
  await expect(done(page)).toContainText(line);
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeFocused();

  // It is in the profile. Undo takes it out, and doing it again puts it back.
  await done(page).getByRole('button', { name: 'Undo' }).click();
  await expect(finding(page)).toContainText('Improved conversion by rebuilding the signup form');
  await finding(page).getByRole('radio', { name: 'By percent', exact: true }).check();
  await blanks.fill('12');
  await finding(page).getByRole('button', { name: 'Put it on my resume' }).click();
  await expect(done(page)).toContainText(line);

  // A weak opening: a stronger word in one press.
  await reach(page, 'weak-opening');
  await finding(page).getByRole('radio', { name: 'Oversaw', exact: true }).check();
  await expect(finding(page).getByTestId('review-sentence')).toHaveText(
    'Oversaw the refunds roadmap',
  );
  await finding(page).getByRole('button', { name: 'Put it on my resume' }).click();
  await expect(done(page)).toContainText('Oversaw the refunds roadmap');

  // One is left as it is. It stays away, and can be brought back.
  const title = await finding(page).getByRole('heading').innerText();
  await finding(page).getByRole('button', { name: 'Leave it as it is' }).click();
  await expect(done(page)).toContainText('Left as it is.');
  await page.reload();
  const aside = page.getByTestId('review-aside');
  await aside.getByText('1 left as it is').click();
  await aside.getByRole('button', { name: /Bring back/ }).click();
  await expect(aside).toHaveCount(0);
  await expect(finding(page).getByRole('heading')).toHaveText(title);

  await page.goto('/profile');
  await expect(page.getByRole('listitem').filter({ hasText: line }).last()).toBeVisible();
  await expect(page.getByText('Oversaw the refunds roadmap').first()).toBeVisible();
});
