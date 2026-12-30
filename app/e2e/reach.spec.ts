import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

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

const POST = `We are hiring! Growth Product Manager at Harbourline Foods, Pune
Salary: 24-32 LPA
- Own the checkout and the first order of new customers
- SQL and experiment design
Pay a refundable registration fee of Rs. 999 to book your interview slot.`;

/** On a phone both ways in are behind one button. */
async function openWayIn(page: Page, name: string): Promise<void> {
  const link = page.getByRole('link', { name, exact: true });
  if ((page.viewportSize()?.width ?? 0) <= 640) {
    await expect(link).toHaveCount(0);
    await page.getByRole('button', { name: 'Add a job or write to a company' }).click();
  }
  await link.click();
}

test('a candidate adds a job they found, sees the warning and the fit, and takes it off again', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'addjob');
  await page.goto('/matches/add');
  await expect(page.getByText("Your profile isn't confirmed yet")).toBeVisible();
  seedMatchesFor(email);

  await page.goto('/matches');
  await openWayIn(page, 'Add a job');
  // A site that refuses to be read is never opened: the text is asked for.
  await page.getByLabel('Link to the job, or its whole text').fill('linkedin.com/jobs/view/123');
  await page.getByRole('button', { name: 'Read the job' }).click();
  await expect(page.getByTestId('need-text')).toContainText('LinkedIn');
  await page.getByLabel('Text of the job').fill(POST);
  await page.getByRole('button', { name: 'Read the job' }).click();

  await expect(page.getByTestId('cautions')).toContainText('It asks for money');
  await expect(page.getByLabel('Job title')).toHaveValue('Growth Product Manager');
  await expect(page.getByLabel('Company', { exact: true })).toHaveValue('Harbourline Foods');
  await expect(page.getByLabel('Place')).toHaveValue('Pune');
  await expectNoSidewaysScroll(page);
  await page.getByLabel('Job title').fill('');
  await page.getByRole('button', { name: 'Add to my jobs' }).click();
  await expect(page.getByText('Add the job title.')).toBeVisible();
  await page.getByLabel('Job title').fill('Growth Product Manager');
  await page.getByRole('button', { name: 'Add to my jobs' }).click();

  await expect(page).toHaveURL(/\/matches\/\d+$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Growth Product Manager' }),
  ).toBeVisible();
  await expect(page.getByText('Added by you')).toBeVisible();
  await expect(page.getByTestId('cautions')).toContainText('registration fee');
  await expect(page.getByRole('link', { name: /Start pitch/ }).first()).toBeVisible();
  const address = page.url();

  // Nobody else can open it.
  const other = await browser.newContext({ baseURL: baseURL as string });
  const theirs = await other.newPage();
  seedMatchesFor(await signInAsNew(theirs, browser, baseURL as string, 'addjobother'));
  await theirs.goto(address);
  await expect(theirs.getByRole('heading', { name: 'This job was not found' })).toBeVisible();
  await other.close();

  await page.getByRole('button', { name: /^More for/ }).click();
  await expect(page.getByRole('link', { name: 'Share in a group' })).toHaveCount(0);
  await page.getByRole('button', { name: /Remove this job/ }).click();
  await expect(page).toHaveURL(/\/matches$/);
  await page.goto('/matches?view=saved');
  // Inside the page only: while it streams in, a hidden copy waits after it.
  await expect(page.locator('#main').getByText('Nothing saved yet')).toBeVisible();
});

test('a candidate writes to a company that has posted no job', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'writeto');
  seedMatchesFor(email);
  await page.goto('/matches');
  await openWayIn(page, 'Write to a company');
  // The website is asked for only when the company is not one of ours.
  await page.getByLabel('Company', { exact: true }).fill('Harbourline Foods');
  await page.getByRole('button', { name: 'Write the pitch' }).click();
  await expect(page.getByText('or add its website')).toBeVisible();
  await page.getByLabel('Company website').fill('harbourline.example');
  await page.getByLabel('How big is it?').selectOption('small');
  await page.getByLabel('What work would you do there?').fill('Head of growth');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Write the pitch' }).click();

  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  await expect(page.getByText('Harbourline Foods · No posted job')).toBeVisible();
  const body = page.getByTestId('email-body');
  await expect(body).toContainText('I am writing with an idea, not in answer to a job post.');
  // The canned draft speaks of a post. There is none, so that sentence is gone.
  await expect(body).not.toContainText('Your post says');
  await expect(page.getByRole('link', { name: 'See the job' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.goto('/tracker');
  await expect(page.getByText('Harbourline Foods · No posted job')).toBeVisible();
});
