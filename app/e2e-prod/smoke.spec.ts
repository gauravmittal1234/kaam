import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '../e2e/test';
import { codeIn, fictionalEmail } from '../e2e/helpers';
import { ScriptedAssistant } from '../e2e/mcp-client';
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

/** Run one of the scripts the browser tests use, against the test database. */
function runForTests(...args: string[]): void {
  execFileSync('npx', ['tsx', ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: PRODUCTION_SERVER_ENV.DATABASE_URL,
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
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
  await expect(
    page.getByRole('heading', { level: 1, name: 'Start with your resume' }),
  ).toBeVisible();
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

  await page.getByRole('button', { name: 'Your menu' }).click();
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

test('no insider session can be booked in production, and the screens say so', async ({ page }) => {
  // Sample people, put straight into the test database: the server itself stays as it is.
  execFileSync('npx', ['tsx', 'scripts/e2e-insiders.ts', 'people'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: PRODUCTION_SERVER_ENV.DATABASE_URL,
      NODE_ENV: 'development',
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
  const problems = await watchForProblems(page);
  const email = fictionalEmail('prod.books');
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);

  await page.goto('/insiders');
  await expect(page.getByTestId('booking-off')).toContainText('not open yet');
  // Nobody is shown, and nothing leads there, while nobody can be booked.
  await expect(page.locator('main a[href^="/insiders"]')).toHaveCount(0);
  await page.goto('/network');
  await expect(page.locator('a[href^="/insiders"]')).toHaveCount(0);
  await page.goto('/insiders/sessions');
  await expect(page.getByTestId('booking-off')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue to payment' })).toHaveCount(0);
  await page.goto('/insiders/offer');
  await expect(page.getByTestId('booking-off')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);
});

test('an AI assistant connects to the production build and reads', async ({ page, baseURL }) => {
  const problems = await watchForProblems(page);
  const assistant = await ScriptedAssistant.start(
    PRODUCTION_SERVER_ENV.APP_URL,
    'Production Assistant',
    'auto',
    baseURL as string,
  );
  try {
    await page.goto(await assistant.askToConnect());
    const email = fictionalEmail('prod.assistant');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('Code').fill(await readCodeFromRelay(email));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('consent')).toContainText('Production Assistant');
    await page.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('The assistant is connected.')).toBeVisible();
    await assistant.finish();
    expect((await assistant.use('list_pitches')).data).toMatchObject({ pitches: [] });
    await page.goto('/connect-ai');
    await expect(page.getByTestId('connected-apps')).toContainText('Production Assistant');
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  } finally {
    await assistant.stop();
  }
});

test('a web resume is styled under the production policy, and its PDF is made', async ({
  page,
}) => {
  const problems = await watchForProblems(page);
  const email = fictionalEmail('prod.resume');
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
  runForTests('scripts/e2e-seed-matches.ts', email);

  await page.goto('/resume');
  await expect(page.getByTestId('resume-preview')).toContainText('Asha Sample');
  const mine = await page.request.get('/api/resume/pdf');
  expect((await mine.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const address = `prod-${Date.now()}`;
  await page.goto('/resume/web');
  await page.getByLabel('Address').fill(address);
  await page.getByRole('checkbox', { name: 'Nobody can contact me from this page' }).check();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('web-link')).toBeVisible();

  const response = await page.goto(`/r/${address}`);
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toMatch(/style-src 'self' 'nonce-[^']+'(;|$)/);
  expect(headers['x-robots-tag']).toContain('noindex');
  await expect(page.getByRole('heading', { level: 1, name: 'Asha Sample' })).toBeVisible();
  // Its own stylesheet was let through.
  const button = page.locator('#top').getByRole('link', { name: 'Resume PDF' });
  // Every design draws a line around this button; without the stylesheet it is a plain link.
  await expect(button).toHaveCSS('box-shadow', /inset$/);
  await expect(button).toHaveCSS('min-height', '46px');
  const file = await page.request.get(`/r/${address}/resume.pdf`);
  expect(file.headers()['content-type']).toBe('application/pdf');
  expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');
  expect(problems).toEqual([]);
});

test('the staff desk works under the production policy, and is hidden from everyone else', async ({
  page,
}) => {
  const email = fictionalEmail('prod.desk');
  execFileSync('npx', ['tsx', 'scripts/staff.ts', 'add', email, 'Desk Sample'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: PRODUCTION_SERVER_ENV.DATABASE_URL,
      NODE_ENV: 'development',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
  expect((await page.goto('/staff'))?.status()).toBe(404);
  const problems = await watchForProblems(page);
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  for (const [address, title] of [
    ['/staff/companies', 'Companies'],
    ['/staff/groups', 'Group reports'],
    ['/staff/insiders', 'Insiders'],
    ['/staff/waitlist', 'Waitlist'],
    ['/staff/log', 'Log'],
  ] as const) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  }
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === '__Host-rolish_staff')).toMatchObject({
    httpOnly: true,
    secure: true,
  });
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);
});

test('the waitlist takes nobody in while no legal name and contact are set', async ({
  request,
}) => {
  for (const origin of ['http://localhost:3105', 'https://rolish.in']) {
    const response = await request.post('/api/waitlist', {
      headers: { Origin: origin },
      data: { name: 'Asha Sample', email: 'asha@example.test', agree: 'yes' },
    });
    expect(response.status()).toBe(403);
    expect(response.headers()['access-control-allow-origin']).toBeUndefined();
  }
});

test('without an AI no browser can be connected for interview notes, and the screen says so', async ({
  page,
  request,
}) => {
  const problems = await watchForProblems(page);
  const email = fictionalEmail('prod.notes');
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/notetaker/connect');
  await expect(page.getByText('Interview notes are not switched on')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get a code' })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);

  // The signed-in session is no key to the extension's API, and nothing there is cached.
  const answer = await page.request.get('/api/notetaker/v1/interviews');
  expect(answer.status()).toBe(401);
  expect(answer.headers()['cache-control']).toContain('no-store');
  expect(await answer.json()).toMatchObject({ error: { code: 'unauthorised' } });
  const wrong = await request.post('/api/notetaker/v1/pair', {
    data: { code: 'ABCDEFGH', deviceLabel: 'Chrome' },
  });
  expect(wrong.status()).toBe(400);
});

test('a page fetched ahead of time carries the same policy, and a secret link is never kept', async ({
  request,
}) => {
  const ahead: Record<string, string>[] = [
    {},
    { purpose: 'prefetch' },
    { rsc: '1', 'next-router-prefetch': '1' },
  ];
  for (const headers of ahead) {
    const how = JSON.stringify(headers);
    const plain = (await request.get('/sign-in', { headers })).headers();
    expect(plain['content-security-policy'], how).toContain("frame-ancestors 'none'");
    expect(plain['x-frame-options'], how).toBe('DENY');
    expect(plain['x-content-type-options'], how).toBe('nosniff');
    expect(plain['strict-transport-security'], how).toContain('max-age=');
    expect(plain['referrer-policy'], how).toBe('strict-origin-when-cross-origin');
    for (const path of ['/p/not-a-real-link', '/waitlist/confirm/abc', '/waitlist/leave/abc']) {
      const secret = (await request.get(path, { headers })).headers();
      expect(secret['cache-control'], `${path} ${how}`).toContain('no-store');
      expect(secret['referrer-policy'], `${path} ${how}`).toBe('no-referrer');
      expect(secret['x-robots-tag'], `${path} ${how}`).toContain('noindex');
      expect(secret['x-frame-options'], `${path} ${how}`).toBe('DENY');
    }
  }
});

test('the development mailbox does not exist in production', async ({ page }) => {
  const response = await page.goto('/dev/mailbox');
  expect(response?.status()).toBe(404);
  await expect(page.getByText('Dev mailbox')).toHaveCount(0);
});

test('a production server refuses to start with development adapters, or without its addresses', async () => {
  const child = spawn('npx', ['next', 'start', '--port', String(REFUSED_PORT)], {
    env: {
      ...process.env,
      ...PRODUCTION_SERVER_ENV,
      NOTIFY_ADAPTER: 'dev',
      LLM_ADAPTER: 'fake',
      DEV_TOOLS: '1',
      APP_URL: '',
      DATABASE_URL: '',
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
  for (const name of ['NOTIFY_ADAPTER', 'LLM_ADAPTER', 'DEV_TOOLS', 'APP_URL', 'DATABASE_URL']) {
    expect(output).toContain(name);
  }
  expect(exitCode).toBe(1);
});

test('the guided tour finds its place under the production policy', async ({ page }) => {
  const problems = await watchForProblems(page);
  const email = fictionalEmail('prod.tour');
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code').fill(await readCodeFromRelay(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home$/);
  const tour = page.getByTestId('tour');
  await tour.getByRole('button', { name: 'Show me around' }).click();
  await expect(tour).toHaveAttribute('data-stop', 'jobs');
  const tab = (await page.locator('nav[aria-label="Main"] a[href="/matches"]').boundingBox())!;
  const light = tour.locator('div[class*="light"]');
  await expect
    .poll(async () => Math.round((await light.boundingBox())!.x))
    .toBe(Math.round(tab.x - 8));
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-stop', 'why');
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);
});
