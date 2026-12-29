import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, fictionalEmail } from './helpers';

/** "Ask for an invite", which exists only with INVITE_REQUESTS_ENABLED=1. */

/** A link in the newest email to this address, once there are at least `count` emails. */
async function linkIn(page: Page, email: string, what: 'confirm' | 'leave', count = 1) {
  const reader = await page.context().newPage();
  try {
    const mails = reader.locator(`[data-testid="dev-mail"][data-to="${email}"]`);
    await expect(async () => {
      await reader.goto('/dev/mailbox');
      expect(await mails.count()).toBeGreaterThanOrEqual(count);
    }).toPass({ timeout: 30_000 });
    const text = await mails.first().getByTestId('dev-mail-body').innerText();
    expect(text).not.toContain('not set');
    return new RegExp(`/waitlist/${what}/[\\w-]{43}`).exec(text)?.[0] ?? '';
  } finally {
    await reader.close();
  }
}

test('ask for an invite, confirm it by a press, and take it back', async ({ page }) => {
  test.setTimeout(120_000);
  const email = fictionalEmail('invite');
  await page.goto('/invite?as=hiring');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('radio', { name: /Hiring/ })).toBeChecked();
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await expect(page.getByText('Asking does not open an account')).toBeVisible();
  await expectNoSidewaysScroll(page);

  const ask = page.getByRole('button', { name: 'Ask for an invite' });
  await page.getByRole('textbox', { name: 'Email' }).fill('asha@');
  await page.getByRole('checkbox').check();
  await ask.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Enter an email like name@company.com.',
  );
  // The problem goes away with the next letter, and what was chosen stays.
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Hiring/ })).toBeChecked();
  await page.getByRole('checkbox').uncheck();
  await ask.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Tick the box');
  await page.getByRole('checkbox').check();
  await ask.click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(email);

  await page.goto(await linkIn(page, email, 'confirm'));
  await expect(page.locator('dl')).toContainText('Hiring');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Yes, I want an invite' }).click();
  await expect(page.getByRole('heading', { name: 'We have your request' })).toBeVisible();

  await page.goto(await linkIn(page, email, 'leave'));
  await page.getByRole('button', { name: 'Leave and delete my details' }).click();
  await expect(page.getByRole('heading', { name: 'You have left the list' })).toBeVisible();
});

test('the way to remove an address answers alike for one nobody gave', async ({ page }) => {
  await page.goto('/invite');
  await page.getByRole('link', { name: 'Remove my address' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Remove my address' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill(fictionalEmail('nobody'));
  await page.getByRole('button', { name: 'Send me the link' }).click();
  await expect(page.getByRole('main')).toContainText('If we hold');
  await expectNoSidewaysScroll(page);
});
