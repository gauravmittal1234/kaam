import { expect, type Page } from '@playwright/test';

/** Who it goes to is the first step of the page; the rest stands in drawers under "About this pitch". */
export type PitchPanel = 'People' | 'Proof' | 'Files' | 'Pay';

/** Bring one on screen. The drawers lie over the page at every width. */
export async function openPanel(page: Page, name: PitchPanel): Promise<void> {
  if (name === 'People') {
    // Who gets it is one line. What changes it, and the way by email, is behind its button.
    const change = page.getByTestId('change-recipient');
    if ((await change.count()) > 0 && (await change.getAttribute('aria-expanded')) === 'false') {
      await change.click();
    }
    return;
  }
  await page
    .getByRole('group', { name: 'About this pitch' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

/** Put the drawer away, as a person must before they can go on. Nothing to do when none is open. */
export async function closeSheet(page: Page): Promise<void> {
  const sheet = page.getByRole('dialog');
  if ((await sheet.count()) === 0) return;
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await sheet.waitFor({ state: 'hidden' });
}

/** The one press that opens what is about to be sent, with who gets it. Nothing goes yet. */
export async function openSend(page: Page) {
  await page.getByTestId('send-to').click();
  const sheet = page.getByRole('dialog', { name: 'Send this pitch?' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Send the pitch on the screen: open what is about to go, and confirm it. */
export async function sendPitchNow(page: Page): Promise<void> {
  const sheet = await openSend(page);
  await sheet.getByTestId('send-pitch').click();
}
