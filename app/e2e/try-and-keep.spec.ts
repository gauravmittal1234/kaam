import { readFile } from 'node:fs/promises';
import { expect, test } from './test';
import { expectNoSidewaysScroll, isPhone, signInAsNew } from './helpers';

test('How it works can be tried: nothing goes before Send, and nothing is kept', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL!, 'tries');
  await page.goto('/how-it-works');
  const it = page.getByTestId('try-it');
  await expect(it).toContainText('Nothing here is saved or sent.');
  await it
    .getByRole('list', { name: 'Example jobs, best fit first' })
    .getByRole('button')
    .first()
    .click();
  await expect(it.getByRole('heading', { name: /We write it, you change it/ })).toBeVisible();
  await it.getByRole('button', { name: 'the first thirty days' }).click();
  await expect(it.getByRole('heading', { name: 'From the job’s own posting' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await it.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(it.getByRole('status')).toContainText('Still only yours.');
  await it.getByRole('button', { name: 'Send it', exact: true }).click();
  await expect(it.getByRole('status')).toContainText('Your yes sent it.');
  await it.getByRole('button', { name: 'Next', exact: true }).click();
  await it.getByRole('slider').fill('6');
  await expect(it).toContainText('Rhea answers');
  await expectNoSidewaysScroll(page);
});

test('Account gives a person a copy of their own data, and says what is not in it', async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await signInAsNew(page, browser, baseURL!, 'keeps');
  await page.goto('/account');
  // On a phone it is a row that opens a sheet.
  await expect(
    isPhone(page)
      ? page.getByRole('button', { name: 'Who sees what' })
      : page.getByRole('heading', { name: 'Who can see what' }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download my data' }).click(),
  ]);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain(email);
  expect(Object.keys(JSON.parse(text) as object)).toContain('notInThisFile');
});
