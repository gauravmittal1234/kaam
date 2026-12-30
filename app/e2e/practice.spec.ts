import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

const STORY =
  'At Lantern Labs the checkout lost many people at the last step. I ran two tests on the form and removed three fields. Drop-off came down from 31% to 22% in two quarters, and it stayed there.';

test('a candidate practises by typing, reads the report, and keeps notes of an interview', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  await signInAsNew(page, browser, baseURL as string, 'practice');

  // Nothing is booked, and there is still something to do.
  await page.goto('/prep');
  await expect(page.getByTestId('practise-first')).toBeVisible();
  await page.goto('/prep/practice');
  // The page streams in, and a forced check does not wait for it to be on the screen.
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await page.locator('input[name=count][value="3"]').check({ force: true });
  await page.getByText('Type it', { exact: true }).click();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page).toHaveURL(/\/live$/, { timeout: 30_000 });
  const stage = page.getByTestId('practice-stage');
  await stage.getByRole('textbox').fill(STORY);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(stage.getByRole('textbox')).toHaveValue('');
  // The rest is left out, and the report is on what was said.
  await page.getByRole('button', { name: 'End', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'End it' }).click();
  const report = page.getByTestId('practice-report');
  await expect(report).toContainText('Drop-off came down from 31% to 22%', { timeout: 60_000 });
  await expectNoSidewaysScroll(page);
  await page.goto('/prep');
  await expect(page.getByTestId('practice-history')).toBeVisible();

  await page.goto('/notetaker/write');
  await page.getByLabel('Company', { exact: true }).fill('Harbour Money');
  await page.getByLabel('Role', { exact: true }).fill('Product Lead');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Save my notes' }).click();
  await expect(page).toHaveURL(/\/notetaker\/notes\/\d+$/, { timeout: 30_000 });
  await page.goto('/notetaker');
  await expect(page.getByTestId('debrief-item')).toContainText('Harbour Money');
  await expectNoSidewaysScroll(page);
});
