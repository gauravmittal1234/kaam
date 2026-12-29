import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './helpers';

/** The shared parts by themselves, on /dev/kit: what a screen may count on from them. */

const focused = (page: Page) => page.locator(':focus');

test('a dialog that deletes starts on the way back, and Escape changes nothing', async ({
  page,
}) => {
  await page.goto('/dev/kit');
  const opener = page.getByRole('button', { name: 'Delete it', exact: true });
  const dialog = page.getByRole('alertdialog', { name: 'Delete this sample?' });
  await expect(async () => {
    await opener.click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(dialog).toContainText('You cannot get it back.');
  await expect(focused(page)).toHaveText('Keep it');

  // The keyboard goes round inside and never reaches the page behind.
  for (let press = 0; press < 5; press += 1) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => {
        const at = document.activeElement;
        return at === document.body || at?.closest('dialog') !== null;
      }),
    ).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.getByTestId('kit-done')).toHaveText('Nothing yet');

  await opener.click();
  await dialog.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page.getByTestId('kit-done')).toHaveText('Deleted');
  await expect(dialog).toHaveCount(0);
});

test('a dialog whose action fails stays open and says why', async ({ page }) => {
  await page.goto('/dev/kit');
  const dialog = page.getByRole('alertdialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Fail' }).click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Yes, try' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That did not work.');
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a drawer takes the keyboard to its first field and gives it back', async ({ page }) => {
  await page.goto('/dev/kit');
  const opener = page.getByRole('button', { name: 'Open drawer' });
  const drawer = page.getByRole('dialog', { name: 'Details' });
  await expect(async () => {
    await opener.click();
    await expect(drawer).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(drawer.getByLabel('Name in drawer')).toBeFocused();
  await expectNoSidewaysScroll(page);
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(opener).toBeFocused();
});

test('the composer sends with Control and Enter, keeps the keyboard, and sends nothing empty', async ({
  page,
}) => {
  await page.goto('/dev/kit');
  const box = page.getByLabel('Sample message');
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const sent = page.getByTestId('kit-sent').locator('li');
  await expect(send).toBeDisabled();
  await expect(async () => {
    await page.getByRole('button', { name: 'Draft for me' }).click();
    await expect(box).toHaveValue('A draft', { timeout: 1000 });
  }).toPass();

  await box.fill('First line');
  const before = (await box.boundingBox())!.height;
  await box.press('End');
  await box.press('Enter');
  await box.press('Enter');
  await box.pressSequentially('Third line');
  expect((await box.boundingBox())!.height).toBeGreaterThan(before);
  await expect(sent).toHaveCount(0);

  await box.press('Control+Enter');
  await expect(sent).toHaveCount(1);
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  await box.press('Control+Enter');
  await expect(sent).toHaveCount(1);
});

test('the bar at the foot never covers the end of the page', async ({ page }) => {
  await page.goto('/dev/kit?view=bar');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.getByText('Paragraph 24.').boundingBox())!;
  const bar = (await page.getByText('Goes to one person.').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
});

test('every section is in reach, and none runs past the edge of a phone', async ({ page }) => {
  await page.goto('/dev/kit?view=sections');
  await expectNoSidewaysScroll(page);
  const main = page.getByRole('navigation', { name: 'Main' });
  const width = page.viewportSize()!.width;
  if (width > 960) {
    await expect(main.getByRole('link')).toHaveCount(7);
    return;
  }
  const more = main.getByRole('button', { name: /^More/ });
  const box = (await more.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(async () => {
    await more.click();
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(sheet.getByRole('link')).toHaveCount(3);
});

test('a toast stands above the bar at the foot and covers no button', async ({ page }) => {
  await page.goto('/dev/kit?view=bar&nav=sections');
  const send = page.getByRole('button', { name: 'Send' });
  const toast = page.getByRole('status').filter({ hasText: 'Sent.' });
  await expect(async () => {
    await send.click();
    await expect(toast).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(async () => {
    const [bar, box] = [
      await send.evaluate((element) => {
        let at: Element | null = element;
        while (at && getComputedStyle(at).position !== 'sticky') at = at.parentElement;
        return at!.getBoundingClientRect().top;
      }),
      (await toast.boundingBox())!,
    ];
    expect(box.y + box.height).toBeLessThanOrEqual(bar);
    expect(box.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  }).toPass();
});
