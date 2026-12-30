import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew, startPitchHere, openMore } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');
const JOB = 'Senior Product Manager, Checkout';

function script(name: string, ...args: string[]): void {
  execFileSync('npx', ['tsx', `scripts/${name}.ts`, ...args], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

/** New windows are written down, not opened: nothing here may reach WhatsApp or LinkedIn. */
async function recordWindows(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const opened: string[] = [];
    (window as unknown as { __opened: string[] }).__opened = opened;
    window.open = (url?: string | URL) => {
      opened.push(String(url));
      return null;
    };
  });
  return () => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
}

test('who can put in a word: one person added by hand gives the job a note to pass on', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const opened = await recordWindows(page);
  script('e2e-seed-matches', await signInAsNew(page, browser, baseURL!, 'word'));

  await page.goto('/network');
  await expect(page.getByRole('heading', { name: 'Who can put in a word for you?' })).toBeVisible();
  const seat = page.getByTestId('word-seat').filter({ hasText: JOB });
  await seat.getByTestId('add-person').click();
  const form = page.getByRole('dialog', { name: 'Add someone you know' });
  await expect(form.getByLabel('Where they work now')).toHaveValue(/Tidewater Pay/);
  await form.getByLabel('Their name').fill('Farah Example');
  await form
    .getByLabel('How you know them')
    .selectOption({ label: 'We worked together at Lantern Labs (fictional)' });
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('known-hiring')).toContainText('Farah Example');
  await expect(seat).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.getByTestId('known-hiring').getByRole('link', { name: JOB, exact: true }).click();
  const known = page.getByTestId('known-people');
  await expect(known).toContainText('You worked together at Lantern Labs (fictional)');
  await known.getByRole('button', { name: /Write a note/ }).click();
  const note = known.getByTestId('connection-note');
  const text = note.getByRole('textbox');
  // Three sentences: the job, one thing from the confirmed profile, and what is asked.
  await expect(text).toHaveValue(
    /^Hi Farah, I’d like to apply for the .+ role at .+\. At Lantern Labs \(fictional\) I [a-z]+ .+\. Could you pass this on to whoever is hiring for it\? https:\/\/\S+$/,
  );
  await expect(text).not.toHaveValue(/₹|lakh/);
  expect(await opened()).toEqual([]);
  // On a phone the one button at the foot is the note's, not the page's.
  const isPhone = (page.viewportSize()?.width ?? 0) <= 640;
  if (isPhone) {
    await expect(page.getByRole('link', { name: /^Start pitch/ }).last()).toBeHidden();
    await expect(note.getByTestId('note-whatsapp-pinned')).toBeInViewport();
  }
  await note.getByTestId(isPhone ? 'note-whatsapp-pinned' : 'note-whatsapp').click();
  await expect(note.getByRole('status')).toContainText('press send there');
  const urls = await opened();
  expect(urls).toHaveLength(1);
  // No number: WhatsApp asks whom it is for.
  expect(urls[0]).toMatch(/^https:\/\/wa\.me\/\?text=Hi%20Farah/);
  await expectNoSidewaysScroll(page);
});

test('a friends group: join by link, a number shown only by choice, a page shared and stopped', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const email = await signInAsNew(page, browser, baseURL!, 'party-owner');
  script('e2e-seed-matches', email);
  script('e2e-seed-funnel', email, '3', '0', '0', '0');

  await page.goto('/groups');
  await page.getByRole('link', { name: 'Start a friends group' }).click();
  await page.getByLabel('Give it a name').fill('Sunday search');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Start the group' }).click();
  await expect(page).toHaveURL(/\/groups\/\d+$/);
  const party = new URL(page.url()).pathname;
  // One member: no week, no pages and no box to write in yet.
  await expect(page.getByTestId('only-you')).toBeVisible();
  await expect(page.getByTestId('party-week')).toHaveCount(0);
  await expect(page.getByTestId('composer-post')).toHaveCount(0);
  await page.getByTestId('party-invite').click();
  await page.getByTestId('make-party-link').click();
  const link = (await page.getByTestId('invite-link').innerText()).trim();

  const context = await browser.newContext({ baseURL });
  const friend = await context.newPage();
  await signInAsNew(friend, browser, baseURL!, 'party-friend');
  await friend.goto(new URL(link).pathname);
  await friend.getByTestId('join-group').click();
  await expect(friend).toHaveURL(new RegExp(`${party}$`));

  // Nobody's number is shown until they turn it on.
  const theirs = friend.getByTestId('party-member').filter({ hasNotText: 'You' });
  await expect(theirs).toContainText('Not shown');
  await page.goto(party);
  await expect(page.getByRole('switch')).not.toBeChecked();
  await page.getByRole('switch').click();
  await expect(page.getByRole('switch')).toBeChecked();
  await friend.reload();
  await expect(theirs).toContainText(/\d\s*sent/);

  // A page: written, shared, read, stopped.
  await page.goto('/matches');
  const job = page.getByTestId('match-row').getByRole('link', { name: JOB, exact: true }).first();
  await page.goto((await job.getAttribute('href')) as string);
  await startPitchHere(page, JOB);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  await expect(async () => {
    await page.goto(party);
    // With nothing shared yet, their own pages stand there to be shared.
    await expect(page.getByRole('button', { name: new RegExp(`^Share ${JOB}`) })).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 60_000 });
  await page.getByRole('button', { name: new RegExp(`^Share ${JOB}`) }).click();
  await expect(page.getByTestId('party-page')).toContainText('The group can read it');
  await friend.reload();
  await friend.getByTestId('party-page').getByRole('link').click();
  // All of the page, not only its title.
  await expect(friend.getByTestId('shared-page').getByRole('heading').nth(2)).toBeVisible();
  await expectNoSidewaysScroll(friend);
  const reading = friend.url();
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(page.getByTestId('party-page')).toHaveCount(0);
  await friend.goto(reading);
  await expect(friend.getByTestId('shared-page')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await context.close();
});

test('your search in one picture: made here, without a name until it is ticked', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'picture');
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: 'Make a picture' })).toHaveCount(0);
  script('e2e-seed-matches', email);
  script('e2e-seed-funnel', email, '12', '4', '2', '0');
  await page.reload();
  await openMore(page, 'More about your plan');
  await page.getByRole('button', { name: 'Make a picture' }).click();
  const picture = page.getByTestId('search-picture');
  await expect(picture).toHaveAttribute('aria-label', /^My job search, .*Sent 12, Heard back 4/);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save picture' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('my-job-search.png');
  await expectNoSidewaysScroll(page);
});
