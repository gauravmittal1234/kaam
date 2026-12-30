import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from './test';
import { makePdf } from '../src/test/pdf';
import { expectNoSidewaysScroll, isPhone, signInAsNew, startPitchFromJobs } from './helpers';

/** The small daily things: the morning email, rules for emails, and what stays to be done. */

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';

function seedMatchesFor(email: string): void {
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

async function candidate(page: Page, browser: Parameters<typeof signInAsNew>[1], base: string) {
  const email = await signInAsNew(page, browser, base, 'daily');
  seedMatchesFor(email);
}

test('the morning email is asked about once, and is changed in Preferences', async ({
  page,
  browser,
  baseURL,
}) => {
  await candidate(page, browser, baseURL as string);
  await page.goto('/matches');
  const ask = page.getByTestId('picks-ask');
  // One thing at a time: on a first visit the hint comes first, and the question the next time.
  // A phone has no hints, so the question is there at once.
  if (!isPhone(page)) {
    await page.getByTestId('tip').getByRole('button', { name: 'Got it' }).click();
    await expect(ask).toBeHidden();
    await page.reload();
  }
  await expect(ask).toContainText('New jobs in your inbox?');
  // The jobs come first: on a phone the first one starts in the upper half of the screen.
  await expect(page.getByTestId('match-row').first()).toBeVisible();
  const first = await page.getByTestId('match-row').first().boundingBox();
  expect(first?.y ?? Infinity).toBeLessThan(380);
  expect((await ask.boundingBox())?.y ?? 0).toBeGreaterThan(first?.y ?? Infinity);
  await expectNoSidewaysScroll(page);
  await ask.getByRole('button', { name: 'Email me' }).click();
  await expect(ask).toBeHidden();
  await page.goto('/preferences#emails');
  const toggle = page.getByRole('switch', { name: 'Email me new jobs on weekday mornings' });
  await expect(toggle).toBeChecked();
  await expect(page.getByTestId('picks-card')).toContainText('The first can come on');
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText('Morning email off.')).toBeVisible();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  // Asked once: it does not come back.
  await page.goto('/matches');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  await expect(ask).toBeHidden();
});

test('a link to stop the morning email that is not a real one says so', async ({ page }) => {
  await page.goto(`/stop-picks/${'x'.repeat(43)}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop these emails' })).toHaveCount(0);
});

test('rules for emails are kept, followed, and a broken one is shown on the draft', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await candidate(page, browser, baseURL as string);
  await page.goto('/preferences#email-rules');
  const card = page.getByTestId('email-rules');
  const add = async (rule: string) => {
    await card.getByLabel('Add a rule').fill(rule);
    await card.getByRole('button', { name: 'Add', exact: true }).click();
  };
  await card.getByRole('button', { name: 'Never mention my notice period' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(1);
  await add('Never mention checkout');
  await expect(card).toContainText('Rolish looks for “checkout” in every draft');
  await add('Sign off as the King');
  await expect(card.getByRole('alert')).toContainText('Your emails end with your name');
  await card.getByRole('button', { name: /^Sign off as / }).click();
  await expect(card.getByRole('listitem')).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await startPitchFromJobs(page, ROLE);
  const broken = page.getByTestId('broken-rules');
  await expect(broken).toContainText('Never mention checkout', { timeout: 60_000 });
  await expect(broken).not.toContainText('notice period');
  await expectNoSidewaysScroll(page);
  // The rule goes, and so does the note.
  await broken.getByRole('link', { name: 'Change your rules' }).click();
  await card.getByRole('button', { name: 'Remove rule: Never mention checkout' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await page.goBack();
  await page.reload();
  await expect(page.getByTestId('doc-email')).toBeVisible();
  await expect(broken).toBeHidden();
});

test('a reminder on an application is set, changed and removed', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await candidate(page, browser, baseURL as string);
  await startPitchFromJobs(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  await page.goto(`/tracker/${new URL(page.url()).pathname.split('/').pop()}`);
  const line = page.getByTestId('reminder');
  await line.getByRole('button', { name: 'Remind me' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remind me' });
  // Nothing about an interview while none is booked.
  await expect(dialog.getByRole('radio')).toHaveCount(4);
  await dialog.getByRole('radio', { name: /Tomorrow/ }).check();
  await dialog.getByLabel('Note (optional)').fill('Ask about the team size');
  await dialog.getByRole('button', { name: 'Set reminder' }).click();
  await expect(line).toContainText('We remind you on');
  await expect(line.getByTestId('reminder-note')).toHaveText('Ask about the team size');
  await expectNoSidewaysScroll(page);
  await line.getByRole('button', { name: 'Change' }).click();
  await expect(dialog.getByLabel('Which day?')).not.toHaveValue('');
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await line.getByRole('button', { name: 'Remove' }).click();
  await expect(line).toContainText('Want to come back to this later?');
});

test('someone with no account sees open jobs that fit four answers', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  // Someone else's account brings the made-up jobs in; the page itself has none.
  await candidate(page, browser, baseURL as string);
  await page.context().clearCookies();
  await page.goto('/preview');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See open jobs that fit you');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  // A way in for those who have an account, and one made-up result that says so.
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
    'href',
    '/sign-in',
  );
  const example = page.getByTestId('preview-example');
  await expect(example).toContainText('An example of one job');
  const form = page.getByTestId('preview-form');
  await form.getByLabel('Kind of work').selectOption('product');
  await form.getByLabel('Years of experience').fill('6');
  await form.getByLabel('Where').selectOption('anywhere');
  await form.getByLabel('Minimum pay').fill('a lot');
  await form.getByRole('button', { name: 'Show jobs' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter the pay in lakh a year');
  // What was typed stays, and none of it is in the address.
  await expect(form.getByLabel('Kind of work')).toHaveValue('product');
  await expect(form.getByLabel('Years of experience')).toHaveValue('6');
  await form.getByLabel('Minimum pay').fill('');
  await form.getByRole('button', { name: 'Show jobs' }).click();
  const jobs = page.getByTestId('preview-job');
  await expect(example).toHaveCount(0);
  await expect(jobs.filter({ hasText: ROLE })).toBeVisible();
  await expect(jobs.first().getByRole('list', { name: 'Why it fits' })).toContainText(
    'Asks for 5+ years. You have 6 years.',
  );
  await expect(page.getByTestId('preview-next')).toContainText('With an account');
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
    'href',
    '/sign-in',
  );
  expect(new URL(page.url()).search).toBe('');
  await expectNoSidewaysScroll(page);
});

test('a visitor sees a first page idea from their resume, and none of it is kept', async ({
  page,
  browser,
  baseURL,
}) => {
  await candidate(page, browser, baseURL as string);
  await page.context().clearCookies();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/preview');
  const form = page.getByTestId('preview-form');
  await form.getByLabel('Kind of work').selectOption('product');
  await form.getByLabel('Years of experience').fill('6');
  await form.getByLabel('Where').selectOption('anywhere');
  await form.getByRole('button', { name: 'Show jobs' }).click();
  await page
    .getByTestId('preview-job')
    .filter({ hasText: ROLE })
    .getByRole('button', { name: /Compare my resume/ })
    .click();
  const idea = page.getByTestId('first-idea');
  await expect(idea).toContainText('We read your resume once and forget it.');
  const compare = idea.getByRole('button', { name: 'Compare with this job' });

  const upload = (lines: string[]) =>
    idea.locator('input[type=file]').setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(makePdf(lines)),
    });
  await upload([]);
  await compare.click();
  await expect(idea.getByRole('alert')).toContainText('It may be a scan or a photo.');

  const line = 'Cut checkout drop-off from 31% to 22% in two quarters';
  await upload([
    'Experience',
    line,
    'Trained store managers to read the daily sales report that we built for forty stores',
  ]);
  await compare.click();
  await expect(idea.getByTestId('idea-pairs').getByRole('listitem').first()).toContainText(line);
  await expect(idea).toContainText('I cut checkout drop-off from 31% to 22% in two quarters.');
  await expect(page.getByTestId('preview-next')).toContainText('We did not save this idea');
  await expectNoSidewaysScroll(page);
  expect(new URL(page.url()).search).toBe('');

  // Looking again starts from nothing: neither the server nor the browser kept it.
  await page.reload();
  await expect(page.getByText(line)).toHaveCount(0);
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toContain('drop-off');

  // With words that fit nothing, it says so.
  await form.getByLabel('Kind of work').selectOption('product');
  await form.getByLabel('Years of experience').fill('6');
  await form.getByLabel('Where').selectOption('anywhere');
  await form.getByRole('button', { name: 'Show jobs' }).click();
  await idea.getByText('Paste the text').click();
  await idea
    .getByRole('textbox')
    .fill(
      'Experience\nLooked after 20 patients on a night ward for three years\nTrained 4 new nurses in the first week of their work, and wrote the rota for the whole ward',
    );
  await compare.click();
  await expect(idea).toContainText('Nothing in your resume fits');
});
