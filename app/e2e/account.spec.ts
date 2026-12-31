import { expect, test } from './test';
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
    await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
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

test('a candidate changes the address they sign in with', async ({ page, browser, baseURL }) => {
  const old = await signInAsNew(page, browser, baseURL!, 'mover');
  const moved = old.replace('@', '.moved@');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change your sign-in email' });
  await dialog.getByLabel('New email').fill(old);
  await dialog.getByRole('button', { name: 'Send me a code' }).click();
  await expect(dialog.getByText('You already sign in with that address.')).toBeVisible();
  await dialog.getByLabel('New email').fill(moved);
  await dialog.getByRole('button', { name: 'Send me a code' }).click();

  await page.getByRole('textbox', { name: 'Code' }).fill('0000 0000');
  await page.getByRole('button', { name: 'Change my email' }).click();
  await expect(page.getByText('That code is not right or has expired.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page
    .getByRole('textbox', { name: 'Code' })
    .fill(await readSignInCode(browser, baseURL!, moved));
  await page.getByRole('button', { name: 'Change my email' }).click();
  await expect(page.getByText(`You now sign in with ${moved}.`)).toBeVisible();
  await expect(page.locator('#email')).toContainText(moved);

  // Still signed in here, and the new address opens the same account from now on.
  await page.goto('/home');
  await expect(page).toHaveURL(/\/home$/);
  await page.context().clearCookies();
  await requestCode(page, moved);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL!, moved));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('the address before takes the account back with one press', async ({
  page,
  browser,
  baseURL,
}) => {
  const old = await signInAsNew(page, browser, baseURL!, 'owner');
  const moved = old.replace('@', '.taken@');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change your sign-in email' });
  await dialog.getByLabel('New email').fill(moved);
  await dialog.getByRole('button', { name: 'Send me a code' }).click();
  const code = page.getByRole('textbox', { name: 'Code' });
  await expect(code).toBeVisible();
  await code.fill(await readSignInCode(browser, baseURL!, moved));
  await page.getByRole('button', { name: 'Change my email' }).click();
  await expect(page.locator('#email')).toContainText(moved);
  await expect(dialog).toBeHidden();

  // Whoever moved it cannot delete it now.
  await page.getByRole('button', { name: 'Delete my account', exact: true }).click();
  await page.getByRole('button', { name: 'Send me a code' }).click();
  await expect(page.getByText(/Your sign-in email changed this week/)).toBeVisible();

  const context = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  const owner = await context.newPage();
  await owner.goto('/dev/mailbox');
  const mail = owner.locator(`[data-testid="dev-mail"][data-to="${old}"]`);
  const link = /\/not-me\/[\w-]{43}/.exec(await mail.filter({ hasText: '/not-me/' }).innerText());
  await owner.goto(link![0]);
  await expect(owner.getByRole('heading', { name: 'Take your account back?' })).toBeVisible();
  await expectNoSidewaysScroll(owner);
  // Opening it is not enough.
  await page.goto('/home');
  await expect(page).toHaveURL(/\/home$/);

  await owner.getByRole('button', { name: 'This was not me' }).click();
  await expect(owner.getByRole('heading', { name: 'Your account is safe' })).toBeVisible();
  await expectNoSidewaysScroll(owner);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/sign-in$/);
  await owner.goto(link![0]);
  await expect(owner.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
  await context.close();
});
