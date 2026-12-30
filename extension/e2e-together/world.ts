import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { addressOf, pageAt, type Variant } from '../e2e/forms';
import { answerProfile, newProfile, type Profile } from '../e2e/profile';
import type { RunnerSite } from '../panel/apply/contract';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const DIST = at('../dist-panel-together');

export const TITLE = 'Growth Product Manager';
/** The post of one job. The word in front of the title makes it another job. */
const postOf = (kind: string) => `${kind}${TITLE} at Harbourline Foods, Pune
Salary: 24-32 LPA
- Own the checkout and the first order of new customers
- SQL and experiment design, pricing and merchant onboarding`;

/** One person, their Chrome with the panel in it, and Rolish itself. */
export interface World {
  app: Page;
  panel: Page;
  context: BrowserContext;
  /** Their profile on Naukri, of which only the resume may be touched. */
  profile: Profile;
  /** What the sites were sent. Each entry is one application. */
  sent: Record<string, unknown>[];
  /** Serve this kind of our copy at the address of a job. */
  serve(link: string, site: RunnerSite, variant: Variant): void;
  /** By host: its pages come only once this is done. */
  hold: Map<string, Promise<void>>;
  close(): Promise<void>;
}

export async function openWorld(baseURL: string): Promise<World> {
  execFileSync('node', ['build-panel.mjs', '--e2e', '--together'], {
    cwd: at('..'),
    env: { ...process.env, ROLISH_ORIGIN: baseURL },
  });
  const folder = mkdtempSync(join(tmpdir(), 'rolish-together-'));
  const context = await chromium.launchPersistentContext(folder, {
    ...{ channel: 'chromium', headless: true, baseURL, viewport: { width: 1200, height: 860 } },
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      // This browser can find no host but this computer.
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
    ],
  });
  const sent: World['sent'] = [];
  const strays: string[] = [];
  const served = new Map<string, string>();
  const hold: World['hold'] = new Map();
  const profile = newProfile();
  await context.route(/^https:/, async (route) => {
    const request = route.request();
    const { pathname, hostname, origin } = new URL(request.url());
    if (pathname === '/sent') {
      sent.push(request.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ body: 'ok' });
    }
    await hold.get(hostname);
    if (await answerProfile(route, profile)) return;
    const html = pageAt(served.get(`${origin}${pathname}`) ?? request.url());
    if (html) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (/hcaptcha|google/.test(hostname)) return route.fulfill({ body: '' });
    if (!pathname.endsWith('/favicon.ico')) strays.push(request.url());
    return route.abort();
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const app = context.pages()[0] ?? (await context.newPage());
  await signIn(app, context);
  // What forms ask everybody, answered once.
  await app.goto('/ready/answers');
  await app.getByLabel('Notice period').fill('30');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('Saved. Every form gets these.')).toBeVisible();
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
  await app.goto('/network/side-panel');
  await app.getByRole('button', { name: /code/i }).first().click();
  const code = (await app.getByTestId('pairing-code').innerText()).trim();
  await panel.locator('#f-code').fill(code);
  await panel.getByRole('tab', { name: 'Apply' }).click();
  await expect(panel.getByRole('heading', { name: 'Choose sites in Rolish' })).toBeVisible();
  return {
    ...{ app, panel, context, sent, hold, profile },
    serve: (link, site, variant) => {
      const { origin, pathname } = new URL(link);
      served.set(`${origin}${pathname}`, addressOf(site, variant));
    },
    close: async () => {
      await context.close();
      rmSync(folder, { recursive: true, force: true });
      expect(strays).toEqual([]);
      expect(profile.touched).toEqual([]);
    },
  };
}

async function signIn(app: Page, context: BrowserContext): Promise<void> {
  const email = `together.${Date.now()}@example.test`;
  await app.goto('/sign-in');
  await app.getByLabel('Email').fill(email);
  await app.getByRole('button', { name: 'Send code' }).click();
  await expect(app.getByLabel('Code')).toBeVisible();
  const mail = await context.newPage();
  await mail.goto('/dev/mailbox');
  const body = mail
    .locator(`[data-testid="dev-mail"][data-to="${email}"] [data-testid="dev-mail-body"]`)
    .first();
  const code = /\b(\d{4}) (\d{4})\b/.exec(await body.innerText());
  await mail.close();
  await app.getByLabel('Code').fill(`${code?.[1]}${code?.[2]}`);
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app).toHaveURL(/\/home$/);
  const kept = app.waitForResponse((response) => response.request().method() === 'POST');
  await app.getByTestId('tour').getByRole('button', { name: 'Not now' }).click();
  await kept;
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: at('../../app'),
    env: {
      ...{ ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, ENV_FILES: 'off' },
      ...{ LLM_ADAPTER: 'fake', FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json', LOG_LEVEL: 'error' },
    },
    stdio: 'pipe',
  });
}

/** Add the job by its link, get it ready, and say yes. Gives the address of its page in Rolish. */
export async function approve({ app }: World, link: string, kind = ''): Promise<string> {
  await app.bringToFront();
  await app.goto('/ready/add');
  await app.getByLabel('Link to the job, or its whole text').fill(link);
  await app.getByRole('button', { name: 'Read the job' }).click();
  await app.getByLabel('Text of the job').fill(postOf(kind));
  await app.getByRole('button', { name: 'Read the job' }).click();
  await app.getByRole('button', { name: 'Add to my jobs' }).click();
  await expect(app).toHaveURL(/\/ready\/\d+$/);
  await app.getByRole('button', { name: 'Get ready' }).click();
  await expect(app.getByTestId('ready-resume')).toBeVisible();
  await app.getByRole('button', { name: /^(Apply for me|Open it in my Chrome)$/ }).click();
  // The first time on a site its rules come first.
  const allow = app.getByRole('alertdialog').getByRole('button', { name: /^Allow/ });
  const inLine = app.getByRole('heading', { name: /^In line|^Filling in|^Needs you/ });
  await expect(allow.or(inLine).first()).toBeVisible();
  if (await allow.isVisible()) await allow.click();
  await expect(
    app.getByRole('button', { name: /^(Apply for me|Open it in my Chrome)$/ }),
  ).toHaveCount(0);
  return app.url();
}

/** They come back to the panel, which then asks Rolish what waits. */
export async function look({ panel }: World): Promise<void> {
  await panel.bringToFront();
  await panel.evaluate(() => window.dispatchEvent(new Event('focus')));
}

/** The tab, other than the panel and Rolish, that says this. */
export async function signed(world: World, words: string | RegExp): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(
      async () => {
        for (const tab of world.context.pages()) {
          if (tab === world.panel || tab === world.app) continue;
          const count = await tab
            .getByText(words)
            .count()
            .catch(() => 0);
          if (count > 0) found = tab;
        }
        return found !== undefined;
      },
      { timeout: 40_000 },
    )
    .toBe(true);
  return found as Page;
}
