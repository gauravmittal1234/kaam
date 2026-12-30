import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '../e2e/test';
import { expectNoSidewaysScroll, isPhone, signInAsNew, startPitchFromJobs } from '../e2e/helpers';
import { closeSheet, openPanel, openSend, sendPitchNow } from '../e2e/pitch-panels';
import { FAKE_GOOGLE_URL } from '../playwright.gmail.config';

/** Connect Gmail, end to end, against the stand-in for Google. */

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';
/** What Google's tokens look like. None may ever reach a browser. */
const TOKEN = /ya29\.|1\/\/[\w-]{20}|4\/0[\w-]{20}|GOCSPX/;

function runScript(name: string, email: string): void {
  execFileSync('npx', ['tsx', `scripts/${name}.ts`, email], {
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

async function google(what: string, input: Record<string, string> = {}): Promise<void> {
  const response = await fetch(`${FAKE_GOOGLE_URL}/_test/${what}`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(200);
}
const mailboxAt = async (address: string) =>
  (await (await fetch(`${FAKE_GOOGLE_URL}/_test/mailbox?of=${address}`)).json()) as {
    hasAccess: boolean;
    sent: { subject: string; to: string }[];
  };

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
const card = (page: Page) => page.getByTestId('mailbox-card');

/** Preferences, at the mailbox. On a phone it is behind a row that opens a sheet. */
async function openMailbox(page: Page): Promise<void> {
  await page.goto('/preferences');
  if (!isPhone(page)) return;
  await page.getByRole('button', { name: /^Gmail/ }).click();
  await expect(page.getByRole('dialog', { name: 'Gmail' })).toBeVisible();
}

/** On the consent screen: choose the account, tick boxes, continue. */
async function agree(
  page: Page,
  address: string,
  boxes: ('Send email' | 'View your email')[] = ['Send email', 'View your email'],
): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Stand-in for Google' })).toBeVisible();
  await page.getByLabel('Account').fill(address);
  for (const box of boxes) await page.getByLabel(box).check();
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function noTokens(page: Page): Promise<void> {
  expect(await page.content()).not.toMatch(TOKEN);
  expect(page.url()).not.toMatch(/code=|state=/);
}

/** A new person with a pitch ready to send, its sheet open, with no mailbox connected. */
async function readyPitch(page: Page, browser: Browser, baseURL: string, label: string) {
  const email = await signInAsNew(page, browser, baseURL, label);
  runScript('e2e-seed-matches', email);
  await startPitchFromJobs(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  const pitchId = new URL(page.url()).pathname.split('/').pop() as string;
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  const id = unique();
  const to = `priya.${id}@tidewater.example`;
  await openPanel(page, 'People');
  const recipients = page.getByTestId('recipients');
  // All three, so that the shared careers inbox is not used: it may have ten pitches a day.
  for (const [type, name, address] of [
    ['hiring_manager', 'Priya Example', to],
    ['recruiter', 'Ravi Example', `ravi.${id}@tidewater.example`],
    ['founder', 'Farah Example', `farah.${id}@tidewater.example`],
  ] as const) {
    await recipients.getByRole('button', { name: 'Add someone' }).click();
    await recipients.getByLabel('Who is this?').selectOption(type);
    await recipients.getByLabel('Their name').fill(name);
    await recipients.getByLabel(/Their work email/).fill(address);
    await recipients.getByRole('button', { name: 'Add this person' }).click();
    await expect(recipients.getByTestId('recipient').filter({ hasText: address })).toBeVisible();
  }
  await closeSheet(page);
  // The sheet that sends it is where a mailbox is connected.
  await openSend(page);
  return { email, pitchId, to };
}

test('connect from a pitch, send, read the reply, disconnect', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const address = `asha.${unique()}@gmail.example`;
  const { pitchId, to } = await readyPitch(page, browser, baseURL as string, 'gmail');

  // Not connected: no Send button, and what Google will say is said here first.
  await expect(page.getByTestId('send-pitch')).toHaveCount(0);
  const panel = page.getByTestId('connect-panel');
  await expect(panel).toContainText('Google will say that Rolish can read all of your email');
  await expect(panel).toContainText('Rolish opens only the threads it started for you');
  await expectNoSidewaysScroll(page);
  await page.getByTestId('connect-gmail').click();
  await agree(page, address);

  // Back on the same pitch, which now says where the email goes from.
  await expect(page).toHaveURL(new RegExp(`/pitches/${pitchId}(#send)?$`));
  // The sheet is open again, and nothing has gone.
  await expect(page.getByTestId('send-envelope')).toContainText(address);
  await noTokens(page);
  expect((await mailboxAt(address)).sent).toHaveLength(0);
  await page.getByTestId('send-pitch').click();
  await expect(page.getByTestId('sent')).toContainText(to, { timeout: 60_000 });
  const { sent } = await mailboxAt(address);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.to).toContain(to);

  // A reply in the Gmail thread shows in Messages.
  await google('reply', {
    address,
    from: `Priya Example <${to}>`,
    body: 'Could we talk on Tuesday?',
  });
  await page.goto(`/messages/${pitchId}`);
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('reply-body')).toHaveText('Could we talk on Tuesday?', {
      timeout: 1000,
    });
  }).toPass({ timeout: 60_000 });
  await noTokens(page);

  // Preferences: whose mailbox it is, and the way out, asked about first.
  await openMailbox(page);
  await expect(card(page).getByTestId('mailbox-address')).toHaveText(address);
  await expectNoSidewaysScroll(page);
  await noTokens(page);
  const question = page.getByRole('alertdialog');
  await page.getByTestId('disconnect-gmail').click();
  await expect(question).toContainText('deletes the text of every reply');
  await question.getByRole('button', { name: 'Keep it' }).click();
  await expect(card(page).getByTestId('mailbox-address')).toBeVisible();
  await page.getByTestId('disconnect-gmail').click();
  await question.getByRole('button', { name: 'Disconnect Gmail' }).click();
  await expect(card(page).getByTestId('mailbox-note')).toContainText('Your Gmail is disconnected.');
  await expect(card(page)).toHaveAttribute('data-state', 'not_connected');
  await expectNoSidewaysScroll(page);
  expect((await mailboxAt(address)).hasAccess).toBe(false);

  // The reply's words are gone; the tracker still knows there was one.
  await page.goto(`/messages/${pitchId}`);
  await expect(page.getByTestId('reply-body')).toContainText('was deleted when you disconnected');
  await expect(page.locator('body')).not.toContainText('Could we talk on Tuesday?');
  await expectNoSidewaysScroll(page);
  await page.goto(`/tracker/${pitchId}`);
  await expect(page.getByTestId('tracker-stage')).toHaveText('Heard back');
  await expect(page.getByTestId('timeline')).toContainText('Reply received');
});

test('every way connecting can go wrong is said plainly, and trying again works', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const address = `ravi.${unique()}@gmail.example`;
  await signInAsNew(page, browser, baseURL as string, 'gmail-trouble');
  await openMailbox(page);
  const note = card(page).getByTestId('mailbox-note');

  await page.getByTestId('connect-gmail').click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(note).toContainText('You cancelled at Google');
  await expectNoSidewaysScroll(page);

  await page.getByTestId('connect-gmail').click();
  await agree(page, address, ['Send email']);
  await expect(note).toContainText('the box for reading email was not ticked');
  await expect(card(page)).toHaveAttribute('data-state', 'not_connected');

  await page.getByTestId('connect-gmail').click();
  await agree(page, address, ['View your email']);
  await expect(note).toContainText('the box for sending email was not ticked');

  // An answer this browser never asked for.
  const callback = await page.request.get('/api/gmail/callback?state=made-up&code=made-up', {
    maxRedirects: 0,
  });
  expect(callback.status()).toBe(303);
  expect(callback.headers()['referrer-policy']).toBe('no-referrer');
  expect(callback.headers()['cache-control']).toBe('no-store');
  await page.goto('/api/gmail/callback?state=made-up&code=made-up');
  await expect(note).toContainText('That visit to Google could not be used');
  await noTokens(page);

  await page.getByTestId('connect-gmail').click();
  await agree(page, address);
  await expect(note).toContainText('Your Gmail is connected.');
  await expect(card(page).getByTestId('mailbox-address')).toHaveText(address);
});

test('an unconfirmed send is settled by hand, and an ended connection is reconnected', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const address = `farah.${unique()}@gmail.example`;
  const { email, pitchId, to } = await readyPitch(page, browser, baseURL as string, 'settle');
  await page.getByTestId('connect-gmail').click();
  await agree(page, address);
  await expect(page).toHaveURL(new RegExp(`/pitches/${pitchId}`));

  // Gmail's answer to the send is lost.
  await google('lose-next-send');
  await page.getByTestId('send-pitch').click();
  await expect(page.getByTestId('sending')).toContainText(/could not confirm/i, {
    timeout: 60_000,
  });
  await expect(page.getByTestId('settle')).toHaveCount(0);
  runScript('e2e-send-long-ago', email);
  await expect(page.getByTestId('settle')).toContainText('Did this email go?');
  await expectNoSidewaysScroll(page);
  await page.getByTestId('settle-not-sent').click();
  await expect(page.getByTestId('send-failure')).toContainText('it was not there');
  expect((await mailboxAt(address)).sent).toHaveLength(0);

  // Google ends the connection before the candidate presses Send again.
  await google('end-access', { address });
  await sendPitchNow(page);
  await expect(page.getByTestId('send-failure')).toContainText('ended the connection', {
    timeout: 60_000,
  });
  await openSend(page);
  await expect(page.getByTestId('connect-panel')).toContainText('Reconnect your Gmail', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('send-pitch')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await openMailbox(page);
  await expect(card(page)).toHaveAttribute('data-state', 'needs_reconnect');
  await expect(card(page)).toContainText(`Google has ended the connection to ${address}`);
  await expectNoSidewaysScroll(page);

  await page.goto(`/pitches/${pitchId}`);
  await openSend(page);
  await page.getByTestId('connect-gmail').click();
  await agree(page, address);
  await expect(page).toHaveURL(new RegExp(`/pitches/${pitchId}`));
  await expect(page.getByTestId('connected-again')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByTestId('send-pitch').click();
  await expect(page.getByTestId('sent')).toContainText(to, { timeout: 60_000 });
  expect((await mailboxAt(address)).sent).toHaveLength(1);
});
