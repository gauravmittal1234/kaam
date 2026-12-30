import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import { Pool } from 'pg';

/** A fresh, clearly fictional address for each test, so runs never collide. */
export function fictionalEmail(label: string): string {
  return `${label}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** The sign-in code in a message: eight digits, written as two groups of four. */
export function codeIn(text: string): string {
  const match = /\b(\d{4}) (\d{4})\b/.exec(text);
  if (!match) throw new Error('No 8-digit code found in the message.');
  return `${match[1]}${match[2]}`;
}

/** Read the newest sign-in code for an address from the development mailbox. */
export async function readSignInCode(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<string> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    await page.goto('/dev/mailbox');
    const body = page
      .locator(`[data-testid="dev-mail"][data-to="${email}"] [data-testid="dev-mail-body"]`)
      // Other mail can arrive in between, such as the note to staff that a company waits.
      .filter({ hasText: /\b\d{4} \d{4}\b/ })
      .first();
    await expect(body).toBeVisible();
    return codeIn(await body.innerText());
  } finally {
    await context.close();
  }
}

export async function requestCode(
  page: Page,
  email: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  if (kind === 'hiring') await page.getByText('Hiring', { exact: true }).click();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
}

/**
 * No part of the page may be wider than the screen. Compared with `clientWidth`, not
 * `window.innerWidth`: on a phone an over-wide page makes `innerWidth` grow with it, so
 * that comparison is always equal and never fails. The page is measured once it has
 * loaded: the text of a streamed page is found before it is shown.
 */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0);
  // What sticks out is named, so that a failure says where to look.
  // Against the width of the screen: a phone makes its page wider when something does not fit.
  const { overflow, out } = await page.evaluate((screen) => {
    const { scrollWidth, clientWidth: inner } = document.documentElement;
    const clientWidth = Math.min(inner, screen ?? inner);
    if (scrollWidth <= clientWidth) return { overflow: 0, out: [] };
    return {
      overflow: scrollWidth - clientWidth,
      out: [...document.querySelectorAll('body *')]
        .filter((node) => node.getBoundingClientRect().right > clientWidth)
        .map((node) => `${node.tagName} ${node.className} "${node.textContent?.slice(0, 40)}"`)
        .slice(0, 8),
    };
  }, page.viewportSize()?.width);
  expect(overflow, `sticks out: ${out.join(' | ')}`).toBeLessThanOrEqual(0);
  await expectSheetsOnScreen(page);
}

/** An open dialog or sheet, once it has slid in, ends on the screen: its last button can be pressed. */
export async function expectSheetsOnScreen(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll('dialog[open]')]
            .map((dialog) => Math.round(dialog.getBoundingClientRect().bottom - innerHeight))
            .filter((under) => under > 0),
        ),
      { message: 'a sheet goes on under the edge of the screen' },
    )
    .toEqual([]);
}

/**
 * The guided tour is offered to everybody new. Tests about something else answer "Not now", as a
 * person would, and go on once the server knows.
 */
export async function closeTour(page: Page): Promise<void> {
  const tour = page.getByTestId('tour');
  const notNow = tour.getByRole('button', { name: 'Not now' });
  await expect(notNow).toBeVisible();
  const kept = page.waitForResponse((response) => response.request().method() === 'POST');
  await notNow.click();
  await kept;
  await expect(tour).toHaveCount(0);
}

/** Sign in as a brand-new fictional person, close the tour and wait for their home screen. */
export async function signInAsNew(
  page: Page,
  browser: Browser,
  baseURL: string,
  label: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<string> {
  const email = fictionalEmail(label);
  await requestCode(page, email, kind);
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(kind === 'candidate' ? /\/home$/ : /\/hiring$/);
  await closeTour(page);
  return email;
}

/** Give a signed-in test person the sample profile, preferences and matches. */
export function seedMatches(email: string): void {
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

/** The number of a company, by its name, in the test database only. */
export async function companyIdOf(name: string): Promise<string> {
  const connectionString = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
  const pool = new Pool({ connectionString });
  try {
    const { rows } = await pool.query<{ id: number }>('SELECT id FROM companies WHERE name = $1', [
      name,
    ]);
    if (rows.length !== 1) throw new Error(`Not one company called ${name}.`);
    return String(rows[0]?.id);
  } finally {
    await pool.end();
  }
}

/** Close every role a hiring account posted on Rolish, in the test database only. */
export async function closePostedRoles(): Promise<void> {
  const connectionString = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
  const pool = new Pool({ connectionString });
  try {
    const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) throw new Error('Not a test database.');
    await pool.query(
      `UPDATE roles SET closed_at = now() WHERE provider = 'kaam' AND closed_at IS NULL`,
    );
  } finally {
    await pool.end();
  }
}

/** Where what else a page offers is behind one button. */
export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 0) <= 640;

/** On a phone, open the button that holds what else the page offers. Elsewhere it is in view. */
export async function openMore(page: Page, name: string): Promise<void> {
  if (isPhone(page)) await page.getByRole('button', { name, exact: true }).click();
}

/**
 * On Jobs, press a role and end on the role's own page. On a wide screen the press opens it
 * beside the list first, which is checked here; the page is where its title leads otherwise.
 */
export async function openRole(page: Page, title: string): Promise<void> {
  const link = page
    .getByTestId('match-row')
    .getByRole('link', { name: title, exact: true })
    .first();
  const address = (await link.getAttribute('href')) as string;
  await link.click();
  if ((page.viewportSize()?.width ?? 0) >= 1100) {
    await expect(page).toHaveURL(new RegExp(`[?&]role=${address.split('/').pop()}(&|$)`));
    await expect(
      page
        .getByRole('complementary', { name: 'The job' })
        .getByRole('heading', { level: 2, name: title, exact: true }),
    ).toBeVisible();
    await page.goto(address);
  }
  await expect(page).toHaveURL(/\/matches\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

/** From Jobs, open a role and start a pitch for it. */
export async function startPitchFromJobs(page: Page, title: string): Promise<void> {
  await page.goto('/matches');
  await openRole(page, title);
  await startPitchHere(page, title);
}

/** From a screen that shows the job: first who it goes to, and only then the writing. */
export async function startPitchHere(page: Page, title: string): Promise<void> {
  await page
    .getByRole('link', { name: `Start pitch for ${title}` })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByTestId('start-route')).toBeVisible();
  await page.getByRole('button', { name: 'Write my pitch' }).click();
}

/** Close a role from its own page: the button asks, and says what it does, before it is done. */
export async function closeRole(page: Page): Promise<void> {
  await openMore(page, 'Edit or close this role');
  await page.getByRole('button', { name: 'Close role' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Close role' }).click();
  await expect(page.getByRole('button', { name: 'Reopen role' })).toBeVisible();
}

/** On a phone a new role is asked for one part a screen, and the button of the bar leads on. */
export async function nextPart(page: Page): Promise<void> {
  if (!isPhone(page)) return;
  const form = page.getByTestId('role-form');
  const now = Number(
    /\d/.exec((await form.getByRole('img', { name: /^Part / }).getAttribute('aria-label')) ?? ''),
  );
  await expect(form.getByRole('button', { name: 'Post role' })).toHaveCount(0);
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(form.getByRole('img', { name: `Part ${now + 1} of 5` })).toBeVisible();
}

/**
 * The end of a page whose main button is in a bar: the bar stands right on the menu, or at the
 * foot of the window, and what comes before it is not under it.
 */
export async function expectBarAtTheEnd(page: Page): Promise<void> {
  const bar = page.locator('[data-action-bar]').filter({ visible: true });
  await expect(bar).toHaveCount(1);
  const measure = () =>
    bar.evaluate((element) => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const box = element.getBoundingClientRect();
      const menu = [...document.querySelectorAll('nav')].find((each) => {
        const style = getComputedStyle(each);
        return style.position === 'fixed' && style.display !== 'none' && each.offsetHeight > 0;
      });
      const before = element.previousElementSibling?.getBoundingClientRect();
      return {
        // One pixel: words only a screen reader gets can make a page that much longer.
        isOnMenu:
          Math.abs((menu?.getBoundingClientRect().top ?? window.innerHeight) - box.bottom) <= 1,
        covered: before ? Math.max(0, Math.round(before.bottom - box.top)) : 0,
      };
    });
  await expect.poll(measure).toEqual({ isOnMenu: true, covered: 0 });
}

/** Where the test wants a look at the screen: `SHOTS=<folder>` keeps pictures of each step. */
export async function look(page: Page, name: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  if (!process.env.SHOTS) return;
  const width = page.viewportSize()?.width;
  await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}.png`, fullPage: true });
}
