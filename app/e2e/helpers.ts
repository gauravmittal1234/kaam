import { expect, type Browser, type Page } from '@playwright/test';

/** A fresh, clearly fictional address for each test, so runs never collide. */
export function fictionalEmail(label: string): string {
  return `${label}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** Read the newest sign-in code for an address from the development mailbox. */
export async function readSignInCode(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<string> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    await page.goto('/dev/mailbox');
    const body = page
      .locator(`[data-testid="dev-mail"][data-to="${email}"] [data-testid="dev-mail-body"]`)
      .first();
    await expect(body).toBeVisible();
    const code = /\b(\d{6})\b/.exec(await body.innerText())?.[1];
    if (!code) throw new Error('No 6-digit code found in the dev mailbox.');
    return code;
  } finally {
    await context.close();
  }
}

export async function requestCode(
  page: Page,
  email: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  if (kind === 'hiring') await page.getByText('Hiring', { exact: true }).click();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
}

/** No part of the page may be wider than the screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Sign in as a brand-new fictional person and wait for their home screen. */
export async function signInAsNew(
  page: Page,
  browser: Browser,
  baseURL: string,
  label: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<string> {
  const email = fictionalEmail(label);
  await requestCode(page, email, kind);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(kind === 'candidate' ? /\/home$/ : /\/hiring$/);
  return email;
}
