import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './helpers';

test('an unauthenticated visit to the candidate home goes to sign-in', async ({ page }) => {
  await page.goto('/home');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('an unauthenticated visit to the hiring home goes to sign-in', async ({ page }) => {
  await page.goto('/hiring');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the root address sends a visitor to sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('pages carry the security headers', async ({ page }) => {
  const response = await page.goto('/sign-in');
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-/);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-powered-by']).toBeUndefined();
});

test('the page loads with no console errors or blocked scripts', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Send code' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);
});

test('the redirect to sign-in is a real HTTP redirect, not a page that loads first', async ({
  request,
}) => {
  const response = await request.get('/home', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()['location']).toMatch(/\/sign-in$/);
});
