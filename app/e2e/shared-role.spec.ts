import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './test';
import {
  closeRole,
  expectBarAtTheEnd,
  expectNoSidewaysScroll,
  fictionalEmail,
  isPhone,
  look,
  readSignInCode,
  signInAsNew,
  nextPart,
} from './helpers';

const RESUME_TEXT = readFileSync(path.join(__dirname, 'fixtures/resume.txt'), 'utf8');

/** The sample companies come with one candidate's matches. */
function seedMatches(email: string): void {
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
}

test('a role is kept while it is written, asked about when its pay is far apart, and its link leads a new person to the job', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const base = baseURL as string;
  const run = `${Date.now()}`;
  const title = `Data Engineer, Payouts ${run}`;

  // A hiring member of a company Rolish knows.
  const first = await (await browser.newContext({ baseURL })).newPage();
  seedMatches(await signInAsNew(first, browser, base, 'seeded'));
  await first.context().close();
  const hiring = await (await browser.newContext({ baseURL })).newPage();
  await signInAsNew(hiring, browser, base, 'sharer', 'hiring');
  await hiring.goto('/hiring/verify');
  await hiring.getByRole('button', { name: 'Use a different work email' }).click();
  const check = hiring.getByTestId('verify-form');
  const work = `sharer.${run}@tidewater.example`;
  await check.getByLabel('Your name').fill('Meera Example');
  await check.getByLabel('Your job title').fill('Head of Data');
  await check.getByLabel('Work email').fill(work);
  await check.getByRole('button', { name: 'Send code' }).click();
  const code = hiring.getByTestId('code-form');
  await expect(code).toContainText(work);
  await code.getByLabel('Code from the email').fill(await readSignInCode(browser, base, work));
  await code.getByRole('button', { name: 'Check my work email' }).click();
  await expect(hiring).toHaveURL(/\/hiring\/roles\/new$/);

  // What is typed is there after the page is left, and starting over can be taken back.
  const form = hiring.getByTestId('role-form');
  await form.getByLabel('Role title').fill(title);
  await nextPart(hiring);
  await form.getByLabel('Location').fill('Pune');
  await nextPart(hiring);
  await form.getByLabel('Pay from').fill('12');
  await form.getByLabel('Pay to').fill('180');
  await expect(form).toContainText('Draft kept');
  await hiring.goto('/hiring');
  await hiring.goto('/hiring/roles/new');
  await expect(form).toContainText('This is the draft you left here.');
  await expect(form.getByLabel('Role title')).toHaveValue(title);
  await form.getByRole('button', { name: 'Start over' }).click();
  await expect(form.getByLabel('Role title')).toHaveValue('');
  await hiring.getByRole('button', { name: 'Undo' }).click();
  await expect(form.getByLabel('Role title')).toHaveValue(title);
  await expectNoSidewaysScroll(hiring);

  // Fifteen times the bottom is asked about before anybody reads it.
  await nextPart(hiring);
  await nextPart(hiring);
  if (!isPhone(hiring)) {
    await form
      .getByLabel('Description')
      .fill('Own the payouts tables that small merchants read every day.');
  }
  await form.getByRole('button', { name: isPhone(hiring) ? 'Next' : 'Post role' }).click();
  await expect(form).toContainText('The top is 15 times the bottom.');
  await expect(hiring).toHaveURL(/\/hiring\/roles\/new$/);
  await form.getByRole('button', { name: 'Yes, up to ₹18 lakh' }).click();
  await expect(form.getByLabel('Pay to')).toHaveValue('18');
  await nextPart(hiring);
  await form
    .getByLabel('Description')
    .fill('Own the payouts tables that small merchants read every day.');
  await nextPart(hiring);
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(hiring).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 30_000 });
  const link = new URL(hiring.url()).pathname.replace('/hiring/roles/', '/matches/');
  const roleId = link.split('/').pop() as string;

  // Signed out, the link shows the job, and says so to whatever previews it.
  const answer = await page.request.get(link, { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toBe(`/sign-in?job=${roleId}`);
  await page.goto(link);
  const job = page.getByTestId('shared-job');
  await expect(job).toContainText(title);
  await expect(job).toContainText('Tidewater Pay');
  await expect(job).toContainText('Pune');
  await expect(job).toContainText('₹12 to 18 lakh a year');
  await expect(page).toHaveTitle(new RegExp(`^${title} at Tidewater Pay`));
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    'content',
    /Pune · Full time · On site · ₹12 to 18 lakh a year/,
  );
  await expectNoSidewaysScroll(page);
  if (isPhone(page)) {
    // The way to the form is there while the form is not, and gone once it is.
    const bar = page.getByTestId('apply-bar');
    await page.setViewportSize({ width: 375, height: 500 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByLabel('Email')).toBeInViewport();
    await expect(bar).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).toBeVisible();
    await bar.getByRole('link', { name: 'Apply' }).click();
    await expect(page.getByLabel('Email')).toBeInViewport();
    await expect(bar).toBeHidden();
  }

  // A new person comes back to the job once their first run is done.
  const email = fictionalEmail('shared');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  // The code is in the mailbox once it is asked for.
  await expect(page.getByLabel('Code')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Code').fill(await readSignInCode(browser, base, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(new RegExp(`${link}$`));
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByTestId('shared-role').getByRole('link', { name: 'Add your resume' }).click();
  await page.getByText('Paste the text instead').click();
  await page.getByLabel('Resume text').fill(RESUME_TEXT);
  await page.getByRole('button', { name: 'Read this text' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  await page.getByLabel('Roles you want').fill('Data Engineer');
  await page.getByLabel('Roles you want').press('Enter');
  // One question at a time, and the last one leads on.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Open to remote roles').check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByLabel(/^Minimum fixed pay|least/i).first()).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'See my jobs' }).click();
  await expect(page).toHaveURL(new RegExp(`${link}$`));
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  // The comparing ends by itself in the whole job.
  await expect(page.getByTestId('role-description')).toBeVisible({ timeout: 90_000 });
  if (isPhone(page)) await expectBarAtTheEnd(page);

  // A closed role is not hinted at, and neither is a number with none.
  await hiring.goto(`/hiring/roles/${roleId}`);
  if (isPhone(hiring)) {
    // Thinking again leaves the keyboard where it was, and leaving the menu puts it on its button.
    const more = hiring.getByRole('button', { name: 'Edit or close this role', exact: true });
    await more.click();
    await hiring.getByRole('button', { name: 'Close role' }).click();
    await expect(hiring.getByRole('alertdialog')).toBeVisible();
    await hiring.keyboard.press('Escape');
    await expect(hiring.getByRole('alertdialog')).toBeHidden();
    await expect(hiring.getByRole('button', { name: 'Close role' })).toBeFocused();
    await hiring.keyboard.press('Escape');
    await expect(more).toBeFocused();
  }
  await closeRole(hiring);
  const stranger = await (
    await browser.newContext({ baseURL, viewport: page.viewportSize() })
  ).newPage();
  for (const id of [roleId, '99999999']) {
    await stranger.goto(`/matches/${id}`);
    await expect(stranger).toHaveURL(new RegExp(`/sign-in\\?job=${id}$`));
    await expect(stranger).toHaveTitle(/^Sign in/);
    await expect(stranger.getByRole('heading', { level: 1 })).toHaveText(
      'Sign in to look for this job',
    );
    await expect(stranger.getByText('it may be closed')).toBeVisible();
    await expect(stranger.getByLabel('Email')).toBeVisible();
    await expectNoSidewaysScroll(stranger);
    await look(stranger, 'closed-job');
    await expect(stranger.getByRole('button', { name: 'Send code' })).toBeVisible();
    await expect(stranger.getByTestId('shared-job')).toHaveCount(0);
  }
  await stranger.context().close();
  await hiring.context().close();
});
