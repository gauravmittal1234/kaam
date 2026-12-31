import { expect, test } from './test';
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
  expect(code).toMatch(/^\d{8}$/);
  // Typed the way the email shows it, in two groups of four.
  await page.getByLabel('Code').fill(`${code.slice(0, 4)} ${code.slice(4)}`);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Start with your resume' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add your resume' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  const cookies = await page.context().cookies();
  const session = cookies.find((cookie) => cookie.name === 'rolish_session');
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' });

  // A candidate cannot open the hiring side, and is told why.
  await page.goto('/hiring');
  await expect(page).toHaveURL(/\/home\?side=other$/);
  await expect(page.getByTestId('other-side')).toBeVisible();

  await page.getByRole('button', { name: 'Your menu' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a wrong code is refused with a clear message', async ({ page, browser, baseURL }) => {
  const email = fictionalEmail('wrong');
  await requestCode(page, email);
  const code = await readSignInCode(browser, baseURL as string, email);
  await page.getByLabel('Code').fill(code === '00000000' ? '00000001' : '00000000');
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
  // Phase 5 replaced the placeholder: a new hiring member is told what to do first.
  await expect(page.getByRole('heading', { name: 'Set up your hiring account' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a code only works in the browser that asked for it', async ({ page, browser, baseURL }) => {
  const email = fictionalEmail('meena');
  await requestCode(page, email);
  const code = await readSignInCode(browser, baseURL as string, email);

  // Someone else who knows the email, and even the code, in a different browser.
  const other = await browser.newContext({ baseURL });
  const otherPage = await other.newPage();
  await requestCode(otherPage, email);
  await otherPage.getByLabel('Code').fill(code);
  await otherPage.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    otherPage.getByRole('alert').filter({ hasText: 'not right or has expired' }),
  ).toBeVisible();
  await other.close();

  // The owner's code still works: the stranger's request and wrong guess did not touch it.
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('the link for hiring teams chooses Hiring, and the whole page follows the choice', async ({
  page,
}) => {
  await page.goto('/sign-in?as=hiring');
  const toHiring = page.getByRole('heading', { level: 1, name: 'See how they would do the job' });
  const toCandidates = page.getByRole('heading', {
    level: 1,
    name: 'Show them how you would do the job',
  });
  const example = page.getByRole('complementary');
  await expect(page.getByRole('radio', { name: 'Hiring' })).toBeChecked();
  await expect(toHiring).toBeVisible();
  await expect(toCandidates).toHaveCount(0);
  // A phone shows one thing: the way in. The example is for larger screens.
  const hasExample = page.viewportSize()!.width > 800;
  await expect(example.getByText('Shortlisted')).toBeVisible({ visible: hasExample });

  await page.getByText('Job hunting', { exact: true }).click();
  await expect(toCandidates).toBeVisible();
  await expect(toHiring).toHaveCount(0);
  await expect(example.getByText('Shortlisted')).toBeHidden();
  // The example takes the name being typed, and falls back when there is none.
  await expect(example.getByText('Case study by Asha')).toBeVisible({ visible: hasExample });
  await page.getByLabel('Email').fill('kabir.sample@example.test');
  await expect(example.getByText('Case study by Kabir')).toBeVisible({ visible: hasExample });

  // With the keyboard, as with any choice of two.
  await page.getByRole('radio', { name: 'Job hunting' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Hiring' })).toBeChecked();
  await page.getByLabel('Email').fill(fictionalEmail('panel'));
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
  // The side that was chosen stays beside the code.
  await expect(example.getByText('Shortlisted')).toBeVisible({ visible: hasExample });
  await expectNoSidewaysScroll(page);
});

test('the problem with an address goes away once it is typed again', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('asha@');
  await page.getByRole('button', { name: 'Send code' }).click();
  const problem = page.getByRole('main').getByRole('alert');
  await expect(problem).toBeVisible();
  await page.getByLabel('Email').fill(fictionalEmail('typed'));
  await expect(problem).toHaveCount(0);
});
