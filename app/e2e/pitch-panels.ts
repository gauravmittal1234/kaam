import type { Page } from '@playwright/test';

/** What stands behind the buttons beside a pitch: `recipients`, `claims` and the files. */
export type PitchPanel = 'People' | 'Proof' | 'Files' | 'Pay';

/** Open one. On a wide screen it stands beside the pitch; on a phone it is a sheet over it. */
export async function openPanel(page: Page, name: PitchPanel): Promise<void> {
  const button = page
    .getByRole('group', { name: 'About this pitch' })
    .getByRole('button', { name: new RegExp(`^${name}`) });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
}

/** Put the sheet away, as a person on a phone must before they can go on. Nothing to do on a wide screen. */
export async function closeSheet(page: Page): Promise<void> {
  const sheet = page.getByRole('dialog');
  if ((await sheet.count()) === 0) return;
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await sheet.waitFor({ state: 'hidden' });
}
