import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, fictionalEmail, readSignInCode, requestCode } from './helpers';

test('a candidate signs in with an emailed code, lands on home and signs out', async ({
  page,
  browser,
  baseURL,
}) => {
  const email = fictionalEmail('asha');
  await requestCode(page, email);
  await expect(page.getByText(email)).toBeVisible();
  // The address is never put in the URL.
  expect(page.url()).not.toContain('example.test');
  expect(new URL(page.url()).search).toBe('');

  const code = await readSignInCode(browser, baseURL as string, email);
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(page.getByRole('heading', { name: "Your profile isn't set up yet" })).toBeVisible();
  await expectNoSidewaysScroll(page);

  const cookies = await page.context().cookies();
  const session = cookies.find((cookie) => cookie.name === 'kaam_session');
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' });

  // A candidate cannot open the hiring side.
  await page.goto('/hiring');
  await expect(page).toHaveURL(/\/home$/);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a wrong code is refused with a clear message', async ({ page, browser, baseURL }) => {
  const email = fictionalEmail('wrong');
  await requestCode(page, email);
  const code = await readSignInCode(browser, baseURL as string, email);
  await page.getByLabel('Code').fill(code === '000000' ? '000001' : '000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'not right or has expired' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a new hiring member lands on the hiring home', async ({ page, browser, baseURL }) => {
  const email = fictionalEmail('kabir');
  await requestCode(page, email, 'hiring');
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL as string, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/hiring$/);
  await expect(page.getByRole('heading', { name: "Your company isn't set up yet" })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
