import { expect, test, type Page } from '@playwright/test';
import { PAGES } from '../../extension/e2e/pages';
import { startPanel, type PanelWorld } from './panel-world';

/** The side panel against the running app: see `panel-world.ts` for what is real here. */
let world: PanelWorld;
test.beforeEach(async ({ baseURL }) => {
  world = await startPanel(baseURL as string, Object.values(PAGES));
});
test.afterEach(() => world.stop());

/** Pictures for looking at, in every state. */
const shot = (panel: Page, name: string) =>
  panel.screenshot({ path: `test-results/panel/${name}.png` });

test('a job, a hiring post and a person go from their pages into Rolish', async ({ baseURL }) => {
  test.setTimeout(240_000);
  const { app, panel, seed, connect, clickIconOn } = world;
  seed();
  const elsewhere: string[] = [];
  panel.on('request', (request) => {
    const { origin, protocol } = new URL(request.url());
    if (protocol.startsWith('http') && origin !== new URL(baseURL as string).origin) {
      elsewhere.push(request.url());
    }
  });

  await shot(panel, '01-connect');
  await panel.getByLabel('Paste it here').fill('0000-0000');
  await expect(panel.getByText('This code is not right.').first()).toBeVisible();
  await connect();
  await expect(panel.getByRole('heading', { name: /press the Rolish icon/ })).toBeVisible();
  await shot(panel, '02-idle');

  // A page that is no job: said so, and nothing of it is sent.
  await clickIconOn(PAGES.feed);
  await expect(panel.getByRole('heading', { name: 'No job found on this page' })).toBeVisible();
  await shot(panel, '03-nothing');

  // A job from Naukri, beside their own profile, before anything is saved.
  await clickIconOn(PAGES.naukri);
  await expect(panel.getByRole('heading', { name: 'Senior Product Manager' })).toBeVisible();
  await expect(panel.getByText('On Naukri')).toBeVisible();
  await expect(panel.locator('.fit')).toBeVisible();
  await shot(panel, '04-job');
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await expect(panel.getByText('Saved from Naukri')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Write a case study' })).toBeEnabled();
  await shot(panel, '05-saved');

  // The hiring manager, on the job, with a day to be reminded of.
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await panel.getByLabel('Their name').fill('Asha Rao');
  await panel.getByLabel('Job title').fill('Director of Product');
  await panel.getByLabel('Tomorrow').check({ force: true });
  await shot(panel, '06-add-person');
  await panel.getByRole('button', { name: 'Add to this job' }).click();
  await expect(panel.getByText('Hiring manager · Director of Product')).toBeVisible();
  await expect(panel.getByText(/^Reminder on /)).toBeVisible();
  await panel.getByRole('button', { name: 'Words to send to Asha Rao' }).click();
  await expect(panel.getByLabel(/^Up to 300 letters/)).toHaveValue(/Asha/);
  await shot(panel, '07-words');
  await panel.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await panel.evaluate(() => navigator.clipboard.readText())).toMatch(/Asha/);

  // Applied on the site itself: the day goes to the tracker, and can be taken back.
  await panel.getByRole('button', { name: 'I applied' }).click();
  await shot(panel, '08-applied-when');
  await panel.getByRole('button', { name: 'Mark as applied' }).click();
  await expect(panel.getByText(/^You applied on Naukri on /)).toBeVisible();
  await shot(panel, '09-applied');

  // The same page again: known, and not a second job.
  await clickIconOn(PAGES.naukri);
  await expect(panel.getByText(/^You applied on Naukri on /)).toBeVisible();

  // An opening that somebody wrote as a post, with the person who wrote it.
  await clickIconOn(PAGES.post);
  await expect(panel.getByRole('heading', { name: 'Check it before you save' })).toBeVisible();
  await expect(panel.getByLabel('Job title')).toHaveValue('Senior Product Manager');
  await expect(panel.getByLabel('Company')).toHaveValue('Brindlecart');
  await expect(panel.getByLabel('How to apply')).toHaveValue(/hiring@brindlecart\.example/);
  await shot(panel, '10-post');
  await panel.getByLabel('Job title').fill('Senior Product Manager, Supply');
  await panel.getByRole('button', { name: 'Save the job and the person' }).click();
  await expect(panel.getByText('Saved from a post on LinkedIn')).toBeVisible();
  await expect(panel.getByText('Hiring manager · Head of Product')).toBeVisible();
  await shot(panel, '11-post-saved');

  // Their profile: on that job already, and on another with one more press.
  await clickIconOn(PAGES.profile);
  await expect(panel.getByText(/^Hiring manager on Senior Product Manager, Supply/)).toBeVisible();
  await shot(panel, '12-profile');
  await panel
    .getByLabel('Which job?')
    .selectOption({ label: 'Senior Product Manager, Brindlecart' });
  await panel.getByRole('button', { name: 'Add to this job' }).click();
  await expect(panel.getByRole('heading', { name: 'Write to Meera' })).toBeVisible();
  await shot(panel, '13-profile-added');

  await panel.getByRole('tab', { name: 'Today' }).click();
  await expect(panel.getByText('Saved, nothing written yet')).toBeVisible();
  await shot(panel, '14-today');
  await panel.keyboard.press('ArrowRight');
  await expect(panel.getByRole('heading', { name: 'Answers for forms' })).toBeVisible();
  await shot(panel, '15-answers');
  await panel.locator('.answers button').first().click();
  await expect(panel.locator('#status')).toHaveText('Copied');

  // The app has all of it.
  await app.goto('/matches?view=saved');
  await expect(app.getByText(/^Saved from LinkedIn/).first()).toBeVisible();
  await app.getByRole('link', { name: 'Senior Product Manager, Supply' }).first().click();
  await expect(app.getByText('Meera Sample').first()).toBeVisible();
  await app.screenshot({ path: 'test-results/panel/20-app-job.png', fullPage: true });
  await app.goto('/tracker');
  await expect(app.getByText('Brindlecart').first()).toBeVisible();
  await app.screenshot({ path: 'test-results/panel/21-app-tracker.png' });
  expect(elsewhere).toEqual([]);

  // Removed in the app: the panel asks for a code again and shows nothing of theirs.
  await app.goto('/network/side-panel');
  await app.getByRole('button', { name: 'Remove' }).click();
  await app.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(app.getByText('None yet.')).toBeVisible();
  await clickIconOn(PAGES.naukri);
  await expect(panel.getByLabel('Paste it here')).toBeVisible();
  await expect(panel.getByText('Asha Rao')).toHaveCount(0);
});

test('with nothing yet, offline, and when Rolish does not answer', async () => {
  const { panel, connect, clickIconOn } = world;
  await connect();
  await clickIconOn(PAGES.naukri);
  await expect(panel.getByText(/Confirm your profile/)).toBeVisible();
  await shot(panel, '30-no-profile');
  await panel.getByRole('tab', { name: 'Today' }).click();
  await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
  await shot(panel, '31-today-new');
  await panel.getByRole('tab', { name: 'Answers' }).click();
  await expect(panel.getByRole('button', { name: 'Confirm my profile' })).toBeVisible();
  await shot(panel, '32-answers-new');

  await panel.route('**/api/panel/v1/**', (route) => route.abort());
  await clickIconOn(PAGES.linkedinJob);
  await expect(panel.getByText('Rolish cannot be reached.').first()).toBeVisible();
  // What was read is still there, and can be sent once the connection is back.
  await expect(panel.getByRole('heading', { name: 'Senior Product Manager' })).toBeVisible();
  await shot(panel, '33-offline');
  await panel.unroute('**/api/panel/v1/**');
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.locator('.notice.bad')).toHaveCount(0);

  for (const width of [320, 360, 420]) {
    await panel.setViewportSize({ width, height: 820 });
    expect(
      await panel.evaluate(() => {
        const main = document.getElementById('app') as HTMLElement;
        return main.scrollWidth - main.clientWidth;
      }),
    ).toBe(0);
    await shot(panel, `34-width-${width}`);
  }
});
