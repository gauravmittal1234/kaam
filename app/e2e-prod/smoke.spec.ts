import { spawn } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { codeIn, fictionalEmail } from '../e2e/helpers';
import {
  PRODUCTION_SERVER_ENV,
  REFUSED_PORT,
  SINK_SECRET,
  SINK_URL,
} from '../playwright.prod.config';

/** The sign-in code the production build sent through its webhook, read from the receiver. */
async function readCodeFromRelay(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await fetch(`${SINK_URL}/notices?to=${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${SINK_SECRET}` },
    });
    const { notice } = (await response.json()) as { notice: { body: string } | null };
    if (notice) return codeIn(notice.body);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('No sign-in notice reached the relay.');
}

/** Everything the browser complained about, including anything the policy blocked. */
async function watchForProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.exposeFunction('reportBlocked', (what: string) => {
    problems.push(`blocked by policy: ${what}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { reportBlocked: (what: string) => void }).reportBlocked(
        `${event.violatedDirective} ${event.blockedURI}`,
      );
    });
  });
  return problems;
}

test('sign-in works under the production security policy', async ({ page }) => {
  const problems = await watchForProblems(page);

  const response = await page.goto('/sign-in');
  const headers = response?.headers() ?? {};
  const policy = headers['content-security-policy'] ?? '';
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'(;|$)/);
  expect(policy).toMatch(/style-src 'self' 'nonce-[^']+'(;|$)/);
  expect(policy).not.toContain('unsafe-inline');
  expect(policy).not.toContain('unsafe-eval');
  expect(headers['strict-transport-security']).toContain('max-age=');
  // Development help must not show.
  await expect(page.getByText('dev mailbox')).toHaveCount(0);

  const email = fictionalEmail('prod.asha');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  // The page is styled: the stylesheet was not blocked.
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).not.toBe('rgba(0, 0, 0, 0)');

  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === '__Host-rolish_session')).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  });

  // With the AI off (the production default), the resume step says so instead of failing later.
  await page.goto('/onboarding');
  await expect(page.getByText('switched off right now')).toBeVisible();
  await page.waitForLoadState('networkidle');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(problems).toEqual([]);
});

test('the production policy is enforced: an inline style is blocked and noticed', async ({
  page,
}) => {
  // The check on the check: proves the watcher above would see a real violation.
  const problems = await watchForProblems(page);
  await page.goto('/sign-in');
  await page.evaluate(() => document.body.setAttribute('style', 'outline: 3px solid red'));
  await expect.poll(() => problems.join('\n')).toContain('blocked by policy: style-src');
  expect(await page.evaluate(() => getComputedStyle(document.body).outlineStyle)).toBe('none');
});

test('the development mailbox does not exist in production', async ({ page }) => {
  const response = await page.goto('/dev/mailbox');
  expect(response?.status()).toBe(404);
  await expect(page.getByText('Dev mailbox')).toHaveCount(0);
});

test('a production server refuses to start with development adapters', async () => {
  const child = spawn('npx', ['next', 'start', '--port', String(REFUSED_PORT)], {
    env: {
      ...process.env,
      ...PRODUCTION_SERVER_ENV,
      NOTIFY_ADAPTER: 'dev',
      LLM_ADAPTER: 'fake',
      DEV_TOOLS: '1',
    },
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  const exitCode = await new Promise<number | null>((resolve) => {
    const giveUp = setTimeout(() => {
      child.kill('SIGTERM');
      resolve(null);
    }, 30_000);
    child.on('exit', (code) => {
      clearTimeout(giveUp);
      resolve(code);
    });
  });
  expect(output).toContain('Production cannot start');
  for (const name of ['NOTIFY_ADAPTER', 'LLM_ADAPTER', 'DEV_TOOLS']) expect(output).toContain(name);
  expect(exitCode).toBe(1);
});
