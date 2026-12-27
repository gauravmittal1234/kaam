import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, openRole, signInAsNew } from './helpers';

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

const shot = async (page: Page, name: string) => {
  const folder = process.env.E2E_SHOTS;
  if (!folder) return;
  const file = `prep-${name}-${page.viewportSize()?.width ?? 0}.png`;
  await page.screenshot({ path: path.join(folder, file), fullPage: true });
};
const openPart = async (page: Page, name: string) => {
  const parts = page.getByRole('navigation', { name: 'Parts of your preparation' });
  await parts.getByRole('link', { name }).click();
  await expect(parts.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  await expectNoSidewaysScroll(page);
};

test('a candidate prepares for an interview from a role, reads every part, and nobody else can', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'prep');
  seedMatchesFor(email);

  // From the role itself.
  await page.goto('/matches');
  await openRole(page, ROLE);
  await page.getByRole('button', { name: /^More for/ }).click();
  await page.getByRole('button', { name: /^Prepare for the interview/ }).click();
  await expect(page).toHaveURL(/\/prep\/\d+$/, { timeout: 30_000 });
  const address = page.url();
  await expect(page.getByRole('heading', { level: 1, name: ROLE })).toBeVisible();

  // It arrives by itself: no reload.
  await expect(page.getByRole('heading', { name: 'Know these before you walk in' })).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByTestId('prep-progress')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await expect(page.getByText('12,000 small merchants').first()).toBeVisible();
  // What the AI made up is not shown.
  await expect(page.getByText(/design award|5 million/)).toHaveCount(0);
  await shot(page, 'start');

  // One card at a time, and as many as there is time for.
  const card = page.getByRole('group', { name: 'Card 1 of 5' });
  await expect(card).toBeVisible();
  await page.getByText('5 min', { exact: true }).click();
  await expect(page.getByRole('group', { name: 'Card 1 of 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Your introduction', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tell me about yourself' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Know these before you walk in' })).toBeHidden();

  await openPart(page, 'Company');
  await expect(page.getByRole('table')).toContainText('68');
  const source = page.getByRole('link', { name: /^Source \d+ ?, news\.example/ }).first();
  await expect(source).toHaveAttribute('href', /^https:\/\/news\.example\//);
  await expect(source).toHaveAttribute('rel', /noopener/);
  // On a phone each part of the company opens from its name.
  const projects = page.getByRole('button', { name: 'Projects, now and coming' });
  if (await projects.isVisible()) await projects.click();
  await expect(page.getByText('Late', { exact: true })).toBeVisible();
  await shot(page, 'company');

  await openPart(page, 'Questions');
  const question = page.getByTestId('prep-question').first();
  await expect(question.getByText('What to say')).toBeHidden();
  await question.locator('summary').first().click();
  await expect(question.getByText('What to say')).toBeVisible();
  await expect(question).toContainText('Your resume: “Cut checkout drop-off from 31% to 22%');
  await shot(page, 'questions');

  // Practice: one question, the answer only when asked for, and what was said is counted.
  await page.getByRole('button', { name: 'Start practising' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What to say' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show what to say' }).click();
  await expect(page.getByRole('heading', { name: 'What to say' })).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('img', { name: /^Said aloud: 1 of/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Carry on' })).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Who asks' })
    .getByRole('link', { name: /^You ask them/ })
    .click();
  await expect(page.getByTestId('prep-ask')).toHaveCount(2);
  await page.getByRole('button', { name: 'Take this one' }).first().click();
  const first = await page.getByTestId('prep-ask').first().innerText();
  await expect(page.getByRole('complementary', { name: 'Your card' })).toContainText(first);
  await shot(page, 'ask');

  await openPart(page, 'Estimates');
  const estimate = page.getByTestId('prep-estimate');
  await expect(estimate).toHaveCount(1);
  await estimate.locator('summary').first().click();
  await expect(estimate).toContainText('₹10.8 crore');
  // Another number gives another answer, and the first ones can be had back.
  await estimate.getByRole('textbox').first().fill('1');
  await expect(estimate).not.toContainText('₹10.8 crore');
  await estimate.getByRole('button', { name: 'Put the numbers back' }).click();
  await expect(estimate).toContainText('₹10.8 crore');
  await page.getByTestId('prep-case').locator('summary').first().click();
  await expectNoSidewaysScroll(page);
  await shot(page, 'practice');

  await page.getByRole('link', { name: /^All \d+ sources/ }).click();
  await expect(page.getByRole('listitem').getByRole('link', { name: /pilot/ })).toBeVisible();

  // The role now opens it, and it is listed.
  await page.goto('/prep');
  await expect(page.getByTestId('prep-item')).toHaveCount(1);
  await expect(page.getByTestId('prep-item')).toContainText('Ready');
  await expectNoSidewaysScroll(page);
  await shot(page, 'list');

  // Another candidate gets the same answer as for one that does not exist.
  const other = await browser.newContext({ baseURL: baseURL as string });
  try {
    const theirs = await other.newPage();
    await signInAsNew(theirs, browser, baseURL as string, 'prep-other');
    expect((await theirs.goto(address))?.status()).toBe(404);
    const id = address.split('/').pop();
    expect((await theirs.request.get(`/api/prep/${id}/status`)).status()).toBe(404);
  } finally {
    await other.close();
  }

  // Deleting asks once more.
  await page.goto(address);
  await page.getByText('Write it again, or delete it').click();
  await page.getByRole('button', { name: 'Delete this preparation' }).click();
  await page.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page).toHaveURL(/\/prep$/);
  await expect(page.getByText('Nothing prepared yet')).toBeVisible();
});

test('a candidate prepares for a company typed in by hand', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'prep-typed');
  seedMatchesFor(email);
  await page.goto('/prep/new');
  await expectNoSidewaysScroll(page);
  const form = page.getByTestId('prep-form');
  await form.getByLabel('Company', { exact: true }).fill('Harbour Money');
  await form.getByLabel('Job title').fill('Product Lead');
  // What can be left out waits behind one press.
  await form.getByText('Add more, if you have it').click();
  await form.getByLabel('Company website').fill('not a site');
  await form.getByRole('button', { name: 'Prepare me' }).click();
  await expect(form.getByRole('alert')).toContainText('Check the website');
  // Nothing typed is lost to a mistake.
  await expect(form.getByLabel('Job title')).toHaveValue('Product Lead');
  await shot(page, 'new');
  await form.getByLabel('Company website').fill('harbour.example');
  await form
    .getByLabel('Job description')
    .fill(
      'Own the checkout that small businesses use to take payments. Decide what the checkout team builds next and why.',
    );
  await form.getByRole('button', { name: 'Prepare me' }).click();
  await expect(page).toHaveURL(/\/prep\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Know these before you walk in' })).toBeVisible({
    timeout: 90_000,
  });
});
