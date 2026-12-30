import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from './test';
import {
  expectNoSidewaysScroll,
  isPhone,
  openMore,
  openRole,
  signInAsNew,
  startPitchFromJobs,
} from './helpers';

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';
/** Set to a folder to keep pictures of the screens passed. */
const SHOTS = process.env.E2E_SHOTS;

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

async function settled(page: Page, name: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  if (!SHOTS) return;
  const width = page.viewportSize()?.width;
  await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true });
}

test('a pitch the candidate sent themself is followed, taken back and discarded', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'self-sent'));

  // With nothing waiting, Home still says what to do next.
  await page.goto('/home');
  const next = page.getByTestId('next-steps');
  await expect(next).toContainText('Pitch your best match');
  await settled(page, 'home-best-match');

  await startPitchFromJobs(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  const pitchId = new URL(page.url()).pathname.split('/').pop() as string;
  const status = page.getByTestId('pitch-status');
  await expect(status).toHaveText('Needs your review', { timeout: 90_000 });

  // Nobody to write to is needed, and nothing is approved.
  await openMore(page, 'More');
  const ownWay = page.getByTestId('own-way');
  await ownWay.getByRole('button', { name: 'I sent it myself' }).click();
  const question = page.getByRole('dialog', { name: 'You sent it yourself' });
  await expect(question).toContainText('Rolish sends nothing');
  await settled(page, 'pitch-own-way');
  await question
    .getByRole('group', { name: 'How did you send it?' })
    .getByLabel('On LinkedIn')
    .check();
  await question.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(status).toHaveText('Sent by you');
  await expect(page.getByTestId('approval')).toHaveCount(0);
  await settled(page, 'pitch-sent-by-you');

  await page.goto('/tracker');
  const row = page.getByTestId('tracker-row');
  await expect(row).toHaveAttribute('data-stage', 'sent');
  await expect(row).toContainText('Sent by you');
  await expect(row.locator('[aria-current="step"]')).toHaveText('Now: Sent');
  await settled(page, 'tracker-sent-by-you');
  await page.goto(`/tracker/${pitchId}`);
  await expect(page.getByTestId('tracker-stage')).toHaveText('Sent');
  await expect(page.getByRole('heading', { name: 'You sent this yourself' })).toBeVisible();
  await settled(page, 'application-sent-by-you');
  // It has its place on Applications: Jobs does not offer it again, and a search still finds it.
  const onJobs = page.getByTestId('match-row').filter({ hasText: ROLE });
  await page.goto('/matches');
  await expect(page.getByTestId('match-row').first()).toBeVisible();
  await expect(onJobs).toHaveCount(0);
  // A wide screen says so. A phone leaves it to the count on Applications, right under the list.
  await expect(page.getByText('Jobs you applied to are in Applications.')).toBeVisible({
    visible: !isPhone(page),
  });
  await page.goto(`/matches?q=${encodeURIComponent(ROLE)}`);
  await expect(onJobs).toContainText('Pitch sent');
  await settled(page, 'jobs-search-applied');
  await page.goto('/dev/mailbox');
  await expect(page.locator('[data-testid="dev-sent-mail"]').filter({ hasText: ROLE })).toHaveCount(
    0,
  );

  // Taken back, it is a pitch to review again; discarded, it is gone and can be started anew.
  await page.goto(`/tracker/${pitchId}`);
  await page.getByRole('button', { name: 'I have not sent it' }).click();
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByRole('heading', { name: 'You sent this yourself' })).toHaveCount(0);
  await page.goto(`/pitches/${pitchId}`);
  await openMore(page, 'More');
  await page.getByRole('button', { name: 'Discard this pitch' }).click();
  await settled(page, 'pitch-discard');
  await page.getByRole('button', { name: 'Discard it' }).click();
  await expect(page).toHaveURL(/\/tracker$/);
  await expect(page.getByText('No applications yet')).toBeVisible();
  expect((await page.goto(`/pitches/${pitchId}`))?.status()).toBe(404);
  await page.goto('/matches');
  await openRole(page, ROLE);
  await expect(page.getByRole('link', { name: `Start pitch for ${ROLE}` })).toBeVisible();
});

test('with no address there, the pitch says so before it is written and goes by their own page', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  // Nothing leaves this machine: their page is recorded, not opened.
  await page.context().route(/careers|jobs\./, (route) => {
    const { hostname } = new URL(route.request().url());
    return hostname === new URL(baseURL as string).hostname ? route.continue() : route.abort();
  });
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'on-their-page'));
  const title = 'Senior Product Manager, Care Plans';

  // On the card, and on the step before the writing.
  await page.goto('/matches');
  const card = page.getByTestId('match-row').filter({ hasText: title });
  await expect(card.getByTestId('pitch-route')).toHaveText('We look for an address');
  await openRole(page, title);
  // The job does not say how we look for an address: the page that starts a pitch does.
  await expect(page.getByTestId('pitch-route')).toHaveCount(0);
  await page
    .getByRole('link', { name: `Start pitch for ${title}` })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/pitches\/new\?role=\d+$/);
  const route = page.getByTestId('start-route');
  await expect(route).toContainText(
    'We look for the right address while we write. If there is none, use your pitch on their page.',
  );
  // What a phone draws of it is one short line.
  await expect(route.getByText('We look for the address while we write.')).toBeVisible({
    visible: isPhone(page),
  });
  await settled(page, 'start-no-address');
  await page.getByRole('button', { name: 'Write my pitch' }).click();
  await expect(page).toHaveURL(/\/pitches\/\d+$/);

  const apply = page.getByTestId('apply-on-page');
  await expect(apply).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('send-to')).toHaveCount(0);
  await expect(apply).toHaveAttribute('target', '_blank');
  await apply.click();
  await expect(page.getByTestId('apply-on-page-steps')).toContainText(
    'Rolish sends nothing itself',
  );
  // Nothing is recorded until they say it is done.
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review');
  await apply.click();
  await page.getByRole('button', { name: 'I have applied' }).click();
  await expect(page.getByTestId('pitch-status')).toHaveText('Sent by you');
  await expect(page.getByText(/You sent this yourself on the company’s page/)).toBeVisible();
  await page.goto('/tracker');
  await expect(page.getByTestId('tracker-row').filter({ hasText: title })).toHaveAttribute(
    'data-stage',
    'sent',
  );
});
