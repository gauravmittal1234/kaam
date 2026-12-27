import { expect, test, type Page } from '@playwright/test';
import { INVITED, SINK_SECRET, SINK_URL } from '../playwright.server.config';

async function noticeTo(email: string): Promise<{ body: string } | null> {
  const response = await fetch(`${SINK_URL}/notices?to=${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${SINK_SECRET}` },
  });
  return ((await response.json()) as { notice: { body: string } | null }).notice;
}
async function askForCode(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
}

test('a stranger sees the same screens, but is sent nothing and cannot get in', async ({
  page,
}) => {
  await page.goto('/sign-in');
  await expect(page.getByText('Codes go only to invited email addresses.')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await askForCode(page, 'stranger@example.test');
  await page.getByLabel('Code').fill('12345678');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/code is wrong|not right|expired/i)).toBeVisible();
  expect(await noticeTo('stranger@example.test')).toBeNull();
});

test('an invited person signs in', async ({ page }) => {
  await askForCode(page, INVITED);
  await expect.poll(() => noticeTo(INVITED)).not.toBeNull();
  const code = /\b(\d{4}) (\d{4})\b/.exec((await noticeTo(INVITED))?.body ?? '');
  await page.getByLabel('Code').fill(`${code?.[1]}${code?.[2]}`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Start with your resume' }),
  ).toBeVisible();
});
