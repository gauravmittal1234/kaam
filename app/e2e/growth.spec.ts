import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from './test';
import { fictionalEmail, readSignInCode, signInAsNew, startPitchFromJobs, look } from './helpers';
import { closeSheet, openPanel, openSend } from './pitch-panels';

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';
const COMPANY = 'Tidewater Pay (fictional)';

function seedMatches(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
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

/** Another person, on a screen of the same size. */
async function newPage(browser: Browser, baseURL: string, like: Page): Promise<Page> {
  return (await browser.newContext({ baseURL, viewport: like.viewportSize() })).newPage();
}

test('a friend comes by an invite and sends a pitch, and its page brings somebody at the company', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const base = baseURL as string;

  // The person who invites finds their link in the menu.
  const inviter = await newPage(browser, base, page);
  seedMatches(await signInAsNew(inviter, browser, base, 'inviter'));
  await inviter.goto('/home');
  await inviter.getByRole('button', { name: /^Me|account/i }).click();
  await inviter.getByRole('link', { name: 'Invite friends' }).click();
  await expect(inviter).toHaveURL(/\/invite-friends$/);
  const words = await inviter.getByLabel('Your message').inputValue();
  const link = new URL((/https?:\/\/\S+\/i\/\S+/.exec(words) as RegExpExecArray)[0]);
  expect(link.pathname).toMatch(/^\/i\/[A-Za-z0-9_-]{24}$/);
  // Pitches have no limit while plans are not open, so none are promised.
  await expect(inviter.getByTestId('gift-ticket')).toContainText('No limit on pitches today');
  await look(inviter, 'invite-friends');

  // The friend is told who invited them and what that person will see.
  await page.goto(link.pathname);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Asha invited you to Rolish$/);
  await expect(page.locator('body')).not.toContainText('Asha Sample');
  await expect(page.getByText('Asha will see')).toBeVisible();
  // The example is whole at once on a large screen, and a phone has one thing to do.
  const example = page.getByRole('complementary');
  if (page.viewportSize()!.width > 800) {
    await expect(example).toContainText('Example');
    expect(
      await example.evaluate(
        (node) =>
          node.getAnimations({ subtree: true }).filter((one) => 'animationName' in one).length,
      ),
    ).toBe(0);
  } else {
    await expect(example).toBeHidden();
  }
  await look(page, 'invite');
  await page.getByRole('link', { name: /Join with Asha/ }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText(/Asha/).first()).toBeVisible();
  const email = fictionalEmail('friend');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  // The code is in the mailbox once its box is here.
  await expect(page.getByLabel('Code')).toBeVisible();
  await page.getByLabel('Code').fill(await readSignInCode(browser, base, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);

  await inviter.reload();
  await expect(inviter.getByTestId('friends').getByRole('listitem').first()).toContainText(
    'Joined',
  );

  // The friend sends a first pitch.
  seedMatches(email);
  await startPitchFromJobs(page, ROLE);
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  const pitchId = new URL(page.url()).pathname.split('/').pop() as string;
  const to = `priya.${Date.now()}@tidewater.example`;
  await openPanel(page, 'People');
  const people = page.getByTestId('recipients');
  const add = people.getByRole('button', { name: 'Add someone' });
  if (await add.isVisible()) await add.click();
  await people.getByLabel('Who is this?').selectOption('hiring_manager');
  await people.getByLabel('Their name').fill('Priya Example');
  await people.getByLabel(/Their work email/).fill(to);
  await people.getByRole('button', { name: 'Add this person' }).click();
  await expect(people.getByTestId('recipient').filter({ hasText: to })).toBeVisible();
  await closeSheet(page);
  await (await openSend(page)).getByTestId('send-pitch').click();
  await expect(page.getByTestId('sent')).toContainText(to, { timeout: 60_000 });

  // Asked once whether a friend would like this too, and put away for good.
  await page.goto(`/tracker/${pitchId}`);
  const nudge = page.getByTestId('invite-nudge');
  await expect(nudge).toContainText('Your pitch is out');
  await look(page, 'nudge');
  // It goes at once and is saved just after: a reload in between would cut the saving off.
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      (response.request().postData() ?? '').includes('closed'),
  );
  await nudge.getByRole('button', { name: 'Not now' }).click();
  await expect(nudge).toHaveCount(0);
  await saved;
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('timeline')).toBeVisible();
    await expect(nudge).toHaveCount(0);
  }).toPass({ timeout: 15_000 });

  // The one who invited sees that, and nothing about the job or the company.
  await expect(async () => {
    await inviter.reload();
    await expect(inviter.getByTestId('friends')).toContainText('Sent a first pitch');
  }).toPass({ timeout: 60_000 });
  await expect(inviter.getByTestId('friends')).not.toContainText(/Checkout|Tidewater/);
  await inviter.context().close();

  // The candidate looks at their own page: the way in for the company is not for them.
  await page.goto('/dev/mailbox');
  const mail = page.locator(`[data-testid="dev-sent-mail"][data-to^="${to}"]`);
  const body = await mail.getByTestId('dev-sent-body').innerText();
  const pitchPage = new URL((/https?:\/\/\S+\/p\/\S+/.exec(body) as RegExpExecArray)[0]).pathname;
  await page.goto(pitchPage);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('pitch-door')).toHaveCount(0);

  // Somebody at the company reads it to the end and goes in with their work email.
  const reader = await newPage(browser, base, page);
  await reader.goto(pitchPage);
  const door = reader.getByTestId('pitch-door');
  await expect(door).toContainText(`Hiring at ${COMPANY}?`);
  // Whether anything else was sent there is nobody's business who only has the link.
  await expect(door).not.toContainText(/\d+ (pitch|other|more)/i);
  await look(reader, 'pitch-page');
  await door.getByRole('link', { name: 'See pitches sent to my team' }).click();
  await expect(reader).toHaveURL(/\/sign-in\?as=hiring$/);
  await look(reader, 'sign-in-from-pitch');
  await reader.getByLabel(/email/i).first().fill(to);
  await reader.getByRole('button', { name: 'Send code' }).click();
  // The code is in the mailbox once its box is here.
  await expect(reader.getByLabel('Code')).toBeVisible();
  await reader.getByLabel('Code').fill(await readSignInCode(browser, base, to));
  await reader.getByRole('button', { name: 'Sign in' }).click();
  // Signing in with the work address is the check: only who they are is asked.
  const form = reader.getByTestId('join-form');
  await expect(form).toContainText(to);
  await form.getByLabel('Your name').fill('Priya Example');
  await form.getByLabel('Your job title').fill('Head of Checkout');
  await form
    .getByRole('button', { name: /join|company|go on|continue/i })
    .last()
    .click();
  await expect(reader).toHaveURL(/\/hiring\/applicants/);
  const cameWith = reader.getByTestId('came-with');
  await expect(cameWith).toContainText('The pitch you came with');
  await expect(cameWith).toContainText('Asha Sample');
  await look(reader, 'came-with');
  await cameWith.getByRole('button', { name: 'Put this away' }).click();
  await expect(cameWith).toHaveCount(0);

  // A link that leads nowhere says nothing about any pitch.
  const nowhere = await reader.request.get(`/p/${'x'.repeat(43)}/hiring`, { maxRedirects: 0 });
  expect(nowhere.status()).toBe(404);
  await reader.context().close();
});
