import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, readSignInCode, requestCode, signInAsNew } from './helpers';

for (const kind of ['candidate', 'hiring'] as const) {
  test(`a ${kind} deletes their account with a code, and can join again`, async ({
    page,
    browser,
    baseURL,
  }) => {
    const email = await signInAsNew(page, browser, baseURL!, `leaver-${kind}`, kind);
    await page.getByRole('button', { name: 'Your menu' }).click();
    await page.getByRole('link', { name: 'Account', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
    // Closed until it is asked for; then it says what goes and what stays before any button.
    await expect(page.getByRole('button', { name: 'Send me a code' })).toBeHidden();
    const open = page.getByRole('button', { name: 'Delete my account', exact: true });
    await open.click();
    await expect(page.getByRole('heading', { name: 'What is deleted' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What stays' })).toBeVisible();
    await expectNoSidewaysScroll(page);

    // A press by mistake deletes nothing.
    await page.getByRole('button', { name: 'Send me a code' }).click();
    await expect(page.getByLabel('Code')).toBeVisible();
    await page.getByRole('button', { name: 'Keep my account' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await open.click();
    await page.getByRole('button', { name: 'Send me a code' }).click();
    await page.getByLabel('Code').fill('0000 0000');
    await page.getByRole('button', { name: 'Delete my account for good' }).click();
    await expect(page.getByText('That code is not right or has expired.')).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL!, email));
    await page.getByRole('button', { name: 'Delete my account for good' }).click();
    await expect(page).toHaveURL(/\/account-deleted$/);
    await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.goto(kind === 'candidate' ? '/home' : '/hiring');
    await expect(page).toHaveURL(/\/sign-in$/);

    await requestCode(page, email, kind);
    await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL!, email));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(kind === 'candidate' ? /\/home$/ : /\/hiring$/);
  });
}

test('the account pages need a sign-in', async ({ page }) => {
  for (const path of ['/account', '/hiring/account']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
});
