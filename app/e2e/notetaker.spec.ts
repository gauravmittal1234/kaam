import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew, startPitchFromJobs } from './helpers';
import { connectBrowser, sendRecording } from './notetaker-client';
import { closeSheet, openPanel, sendPitchNow } from './pitch-panels';

const ROLE = 'Senior Product Manager, Checkout';
/** Set to a folder to keep pictures of the screens. */
const SHOTS = process.env.E2E_SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  if (!SHOTS) return;
  const width = page.viewportSize()?.width;
  await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true });
}

/** Reload until what the background worker is doing has happened. */
async function eventually(page: Page, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.reload();
    await check();
  }).toPass({ timeout: 60_000, intervals: [1000, 2000, 3000] });
}

/** A pitch that was sent to one fictional person. Returns its id and their address. */
async function sendPitch(page: Page, browser: Browser, baseURL: string) {
  const email = await signInAsNew(page, browser, baseURL, 'notes');
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: path.resolve(__dirname, '..'),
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
  await startPitchFromJobs(page, ROLE);
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  const pitchId = new URL(page.url()).pathname.split('/').pop() as string;
  const to = `priya.${Date.now()}@tidewater.example`;
  await openPanel(page, 'People');
  const people = page.getByTestId('recipients');
  // Two people of this test's own, so the shared careers inbox is not copied: an address
  // may have one new pitch a week.
  for (const [type, name, address] of [
    ['hiring_manager', 'Priya Example', to],
    ['recruiter', 'Ravi Example', to.replace('priya', 'ravi')],
  ] as const) {
    await people.getByRole('button', { name: 'Add someone' }).click();
    await people.getByLabel('Who is this?').selectOption(type);
    await people.getByLabel('Their name').fill(name);
    await people.getByLabel(/Their work email/).fill(address);
    await people.getByRole('button', { name: 'Add this person' }).click();
    await expect(people.getByTestId('recipient').filter({ hasText: address })).toBeVisible();
  }
  await closeSheet(page);
  await sendPitchNow(page);
  await expect(page.getByTestId('sent')).toContainText(to, { timeout: 60_000 });
  return { pitchId, to };
}

/** On a phone the long parts of a note are rows, closed until pressed. */
async function openRow(page: Page, name: string): Promise<void> {
  const row = page.locator('summary', { hasText: name });
  if (await row.isVisible()) await row.click();
}

test('an interview is recorded, written up, read, and its thank-you note waits for approval', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const { pitchId, to } = await sendPitch(page, browser, baseURL as string);

  // The page records by itself. The extension is offered only once it is in the store.
  const menuLink = page.getByRole('link', { name: 'Interview notes' });
  await page.goto('/tracker');
  await page.getByRole('button', { name: /Your menu/ }).click();
  await expect(page.getByRole('link', { name: 'Interview prep' })).toBeVisible();
  await expect(menuLink).toBeVisible();
  await page.goto('/notetaker');
  await expect(page.getByRole('heading', { level: 1, name: 'Interview notes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Record an interview/ })).toBeVisible();
  await expect(page.locator('main a[href^="/notetaker/connect"]')).toHaveCount(0);
  await shot(page, 'empty');
  await page.goto('/notetaker/connect');
  await expect(page.getByText('It is not in the Chrome Web Store yet')).toBeVisible();
  const api = await connectBrowser(page, baseURL as string);
  await expect(page.getByText('That browser is connected.')).toBeVisible();
  await shot(page, 'connect');
  // Somebody who has a browser connected finds their way back by the menu.
  await page.goto('/tracker');
  await page.getByRole('button', { name: /Your menu/ }).click();
  await menuLink.click();
  await expect(
    page.getByRole('heading', { name: 'Product manager, first interview' }),
  ).toBeVisible();

  const [interview] = await api.listInterviews();
  expect(interview?.roleTitle).toBe(ROLE);
  const id = await sendRecording(api, { interview });

  await page.goto(`/notetaker/${id}`);
  await eventually(page, async () => {
    await expect(page.getByRole('heading', { name: 'What they asked' })).toBeVisible({
      timeout: 1000,
    });
  });
  // Two sides in one order, with the piece that never arrived shown as a gap.
  const turns = page.getByTestId('turn');
  await expect(turns).toHaveCount(4);
  expect(
    await turns.evaluateAll((all) => all.map((turn) => turn.getAttribute('data-speaker'))),
  ).toEqual(['Others', 'You', 'Others', 'You']);
  await expect(page.getByTestId('gap')).toContainText('Your side: This part never reached Rolish.');
  const question = page.locator('[data-testid="point"][data-kind="question"]');
  await expect(question).toContainText('Why do you want this role?');
  await expect(question).toContainText('I ran the pricing test at Lantern Labs');
  await expect(page.getByTestId('practice')).toContainText('AI suggestions');
  // A time leads to that place in the transcript.
  await question.getByRole('link').first().click();
  await expect(page).toHaveURL(/#t1000$/);
  await expect(page.getByTestId('turn').first()).toBeVisible();
  await openRow(page, 'How this was recorded');
  await expect(page.getByText('You confirmed this on')).toBeVisible();
  await shot(page, 'notes');

  // Nobody has written back: the note can be copied, and that is all.
  const note = page.getByTestId('thank-you');
  await expect(note.getByLabel('Thank-you note')).toHaveValue(
    /^Thank you for taking the time to speak with me about the Senior Product Manager, Checkout role\./,
  );
  await expect(note.getByRole('button', { name: 'Use as my reply draft' })).toHaveCount(0);

  // The tracker entry leads here.
  await page.goto(`/tracker/${pitchId}`);
  await expect(page.getByTestId('tracker-notes')).toContainText('Ready');
  await shot(page, 'tracker');

  // Someone replies. Now the note can become a reply draft, which waits to be approved.
  await page.goto('/dev/mailbox');
  const mail = page.locator(
    `[data-testid="dev-sent-mail"][data-direction="out"][data-to^="${to}"]`,
  );
  await mail.getByTestId('simulate-open').click();
  await mail.getByLabel('Reply text').fill('Thanks for your time today.');
  await mail.getByTestId('simulate-send').click();
  await expect(mail.getByTestId('simulate-note')).toContainText('Reply added');
  await page.goto(`/notetaker/${id}`);
  await eventually(page, async () => {
    await openRow(page, 'Say thank you');
    await expect(note.getByRole('button', { name: 'Use as my reply draft' })).toBeVisible({
      timeout: 1000,
    });
  });
  await note.getByRole('button', { name: 'Use as my reply draft' }).click();
  // The development server builds the page the first time it opens.
  await expect(page).toHaveURL(new RegExp(`/messages/${pitchId}$`), { timeout: 30_000 });
  await expect(
    page.getByText('Thank you for taking the time to speak with me').first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review and send' })).toBeVisible();
  await shot(page, 'reply-draft');
  // Nothing went out by itself.
  await page.goto('/dev/mailbox');
  await expect(mail).toHaveCount(1);
});

test('"my voice only", deleting for good, someone else’s notes, and removing a browser', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await signInAsNew(page, browser, baseURL as string, 'voice');
  const api = await connectBrowser(page, baseURL as string, 'Edge on Windows');
  const id = await sendRecording(api, {
    script: {
      mic: [['1|6|I led the billing team at Lantern Labs.', '8|12|I will send my notes.']],
    },
  });
  await page.goto('/notetaker');
  await eventually(page, async () => {
    await expect(page.getByTestId('notes-row')).toContainText('Ready', { timeout: 1000 });
  });
  await expect(page.getByTestId('notes-row')).toContainText('your microphone only');
  await shot(page, 'list');
  await expect(page.getByTestId('notes-row')).toContainText('not linked to a role');
  await page.getByTestId('notes-row').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'What you said' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What they asked' })).toHaveCount(0);
  await openRow(page, 'How this was recorded');
  await expect(page.getByText('No. You said you were wearing headphones')).toBeVisible();

  // Someone else gets the answer for something that does not exist, on screen and in the API.
  const context = await browser.newContext({ baseURL });
  const other = await context.newPage();
  await signInAsNew(other, browser, baseURL as string, 'stranger');
  expect((await other.goto(`/notetaker/${id}`))?.status()).toBe(404);
  await expect(other.getByText('These interview notes were not found')).toBeVisible();
  const theirs = await connectBrowser(other, baseURL as string);
  expect((await theirs.send('DELETE', `/api/notetaker/v1/sessions/ses_${id}`)).status).toBe(404);
  await context.close();

  // Deleting asks once more, then everything is gone.
  await page.getByRole('button', { name: 'Delete this recording' }).click();
  await expect(
    page.getByText('a thank-you note you have already put into a reply stays'),
  ).toBeVisible();
  await shot(page, 'delete');
  await page.getByRole('button', { name: 'Yes, delete everything' }).click();
  await expect(page).toHaveURL(/\/notetaker$/);
  await expect(
    page.getByRole('heading', { name: 'Product manager, first interview' }),
  ).toBeVisible();
  expect((await page.goto(`/notetaker/${id}`))?.status()).toBe(404);

  // A removed browser can do nothing more.
  await page.goto('/notetaker/connect');
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(page.getByTestId('browser-row')).toHaveCount(0);
  expect((await api.send('GET', '/api/notetaker/v1/interviews')).status).toBe(401);
});

test('a hiring account has no interview notes', async ({ page, browser, baseURL }) => {
  await signInAsNew(page, browser, baseURL as string, 'hirer', 'hiring');
  for (const place of ['/notetaker', '/notetaker/connect', '/notetaker/100']) {
    await page.goto(place);
    await expect(page).toHaveURL(/\/hiring/);
  }
});
