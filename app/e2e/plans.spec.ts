import { expect, test } from '@playwright/test';
import { signInAsNew } from './helpers';

/** With plans open: playwright.plans.config.ts. */
test('while plans are off there is no page, no link and no count of what is left', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'noplans');
  expect((await page.goto('/plans'))?.status()).toBe(404);
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Delete my account' })).toBeVisible();
  await expect(page.getByText('Your plan')).toHaveCount(0);
  await expect(page.locator('a[href="/plans"]')).toHaveCount(0);
  await page.goto('/prep/new');
  await expect(page.getByTestId('pass-line')).toHaveCount(0);
});
