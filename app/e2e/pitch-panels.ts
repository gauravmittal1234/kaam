import type { Page } from '@playwright/test';

/** Who it goes to is the first step of the page; the rest stands in drawers under "About this pitch". */
export type PitchPanel = 'People' | 'Proof' | 'Files' | 'Pay';

/** Bring one on screen. The drawers lie over the page at every width. */
export async function openPanel(page: Page, name: PitchPanel): Promise<void> {
  if (name === 'People') {
    // A job that takes applications on Rolish keeps the way by email folded.
    const byEmail = page.getByTestId('by-email');
    if ((await byEmail.count()) > 0 && (await byEmail.getAttribute('open')) === null) {
      await byEmail.locator('summary').click();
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
