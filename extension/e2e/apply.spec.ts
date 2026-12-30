/**
 * Applying, with the real build of the side panel in Chromium. The forms are our own copies,
 * served under the sites' addresses inside the browser, and Chromium can find no host but this
 * computer: nothing here can reach a real site.
 *
 * What it cannot cover: Chrome's own question when a site is switched on (this build has the
 * sites already), and whether the real Naukri looks as assumed. See MANUAL_TEST.md.
 */
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNNER_SITES, type Report, type RunnerSite } from '../panel/apply/contract';
import { placeOf } from '../panel/apply/sites';
import { startRolish, TOKEN, type FakeRolish } from './fake-rolish';
import { addressOf, CITIES, NIGHTS, pageAt, QUESTION, type Variant } from './forms';

const DIST = fileURLToPath(new URL('../dist-panel-e2e', import.meta.url));
/** Set APPLY_SHOTS to a folder to keep a picture of every screen. */
const SHOTS = process.env.APPLY_SHOTS;

let rolish: FakeRolish;
let context: BrowserContext;
let folder: string;
let panel: Page;
/** What the sites were sent. Each entry is one application. */
let sent: Record<string, unknown>[];
/** Addresses that somebody asked for and the copies do not have. */
let strays: string[];

test.beforeEach(async () => {
  rolish = await startRolish();
  sent = [];
  strays = [];
  folder = mkdtempSync(join(tmpdir(), 'rolish-apply-'));
  context = await chromium.launchPersistentContext(folder, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 380, height: 820 },
    deviceScaleFactor: 2,
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
    ],
  });
  await context.route(/^https:/, async (route) => {
    const request = route.request();
    const { pathname, hostname } = new URL(request.url());
    if (pathname === '/sent') {
      sent.push(request.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ body: 'ok' });
    }
    const html = pageAt(request.url());
    if (html) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (/hcaptcha|google/.test(hostname)) {
      return route.fulfill({ contentType: 'text/html', body: '<p>Are you there?</p>' });
    }
    if (!pathname.endsWith('/favicon.ico')) strays.push(request.url());
    return route.abort();
  });
  const id = new URL((await worker()).url()).host;
  await (
    await worker()
  ).evaluate(
    (token) => chrome.storage.local.set({ account: { token, label: 'Meera Sample' } }),
    TOKEN,
  );
  panel = context.pages()[0] ?? (await context.newPage());
  await panel.goto(`chrome-extension://${id}/panel.html`);
  await panel.getByRole('tab', { name: 'Apply' }).click();
});

test.afterEach(async () => {
  await context.close();
  await rolish.close();
  rmSync(folder, { recursive: true, force: true });
  expect(strays).toEqual([]);
});

const worker = async () =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const NAMES: Record<RunnerSite, string> = {
  ...{ greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', naukri: 'Naukri' },
};
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await panel.bringToFront();
  await panel.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
}
const switchOf = (site: RunnerSite) => panel.getByRole('switch', { name: placeOf(site).name });
async function turnOn(site: RunnerSite): Promise<void> {
  await switchOf(site).click();
  await panel.getByRole('button', { name: 'Turn on' }).click();
  await expect(switchOf(site)).toBeChecked();
}
/** One approved application, and the site switched on: it starts by itself. */
async function begin(site: RunnerSite, variant: Variant) {
  const line = rolish.approve(site, addressOf(site, variant));
  await turnOn(site);
  return line;
}
const tabOf = async (site: RunnerSite, variant: Variant): Promise<Page> => {
  const find = () => context.pages().find((page) => page.url() === addressOf(site, variant));
  await expect.poll(find).toBeTruthy();
  return find() as Page;
};
const states = (line: { reports: Report[] }) => line.reports.map(({ state }) => state);

for (const site of RUNNER_SITES) {
  test.describe(NAMES[site], () => {
    test('fills in the form, sends it once and sees the confirmation', async () => {
      const line = await begin(site, 'ok');
      await expect.poll(() => states(line)).toEqual(['submitting', 'applied']);
      expect(sent).toHaveLength(1);
      const file = 'Meera-Sample-Resume.pdf';
      const expected: Record<RunnerSite, Record<string, unknown>> = {
        greenhouse: {
          ...{ first_name: 'Meera', last_name: 'Sample', email: 'meera@example.com', file },
          ...{ phone: '+919876543210', country: 'India +91', question_1: '30 days' },
          // Nobody answered it, and it may be left empty.
          gender: '',
        },
        lever: {
          ...{ name: 'Meera Sample', email: 'meera@example.com', phone: '+919876543210', file },
          ...{ selectedLocation: 'Bengaluru, Karnataka, India', org: 'Northwind Bazaar' },
          'cards[0df5][field0]': '30 days',
          'urls[LinkedIn]': 'https://www.linkedin.com/in/meera-sample',
        },
        ashby: {
          ...{ _systemfield_name: 'Meera Sample', _systemfield_email: 'meera@example.com', file },
          ...{ '6f9c': '+919876543210', relocate: 'yes', aa01: '30 days' },
        },
        naukri: {
          'What is your notice period?': '30 days',
          'What is your current company?': 'Northwind Bazaar',
        },
      };
      expect(sent[0]).toMatchObject(expected[site]);
      await expect(panel.getByText('Applied', { exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: /^Stop/ })).toHaveCount(0);
      if (site === 'greenhouse') await shot('done');
    });

    test('asks the person what nobody has answered', async () => {
      const line = await begin(site, 'question');
      const asked = {
        ...{ state: 'needs_you', reason: 'question' },
        questions: [{ question: QUESTION, options: CITIES }],
      };
      await expect.poll(() => line.reports.at(-1)).toEqual(asked);
      expect(sent).toEqual([]);
      // Naukri asks only after its button is pressed.
      expect(states(line)).toEqual(site === 'naukri' ? ['submitting', 'needs_you'] : ['needs_you']);
      await expect(panel.getByText(QUESTION)).toBeVisible();
      await expect(panel.getByText(CITIES.join(' · '))).toBeVisible();
      if (site === 'greenhouse') await shot('needs-you-question');
    });

    test('leaves a check for a person to the person', async () => {
      const line = await begin(site, 'captcha');
      await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'captcha' }]);
      expect(sent).toEqual([]);
      await expect(panel.getByText(/asks for a check that you are a person/)).toBeVisible();
      if (site === 'greenhouse') await shot('needs-you-check');
    });

    test('stops at a sign-in page, and touches nothing on it', async () => {
      const line = await begin(site, 'sign-in');
      await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'sign_in' }]);
      const tab = await tabOf(site, 'sign-in');
      for (const input of await tab.locator('input').all()) await expect(input).toHaveValue('');
      await expect(panel.getByText('Sign in there, then go on.')).toBeVisible();
    });

    test('stops when the page is not the one it knows', async () => {
      const line = await begin(site, 'changed');
      await expect
        .poll(() => line.reports, { timeout: 30_000 })
        .toEqual([{ state: 'needs_you', reason: 'changed_page' }]);
      const tab = await tabOf(site, 'changed');
      await expect(tab.locator('input')).toHaveValue('');
      expect(sent).toEqual([]);
    });

    test('no confirmation is "could not confirm", and is not tried again', async () => {
      const line = await begin(site, 'silent');
      await expect
        .poll(() => states(line), { timeout: 30_000 })
        .toEqual(['submitting', 'unconfirmed']);
      await expect(panel.getByText(/Could not confirm/)).toBeVisible();
      await panel.reload();
      expect(sent).toHaveLength(1);
      if (site === 'greenhouse') {
        await panel.getByRole('tab', { name: 'Apply' }).click();
        await expect(panel.getByText(/Could not confirm/)).toBeVisible();
        await shot('could-not-confirm');
      }
    });

    test('presses nothing when Rolish did not hear "submitting"', async () => {
      rolish.refuse = 'submitting';
      const line = await begin(site, 'ok');
      await expect.poll(() => states(line)).toEqual(['stopped']);
      await expect(panel.getByText(/could not be reached, so nothing was sent/)).toBeVisible();
      expect(sent).toEqual([]);
    });
  });
}

test('a limit switches the site off', async () => {
  const line = await begin('naukri', 'limit');
  await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'blocked' }]);
  await expect(switchOf('naukri')).not.toBeChecked();
});

test('a job on the company’s own site is left to the person', async () => {
  const line = await begin('naukri', 'elsewhere');
  await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'other_site' }]);
  await expect(panel.getByText(/applied for on another site/)).toBeVisible();
});

test('a check after the press is done by the person, and then it is confirmed', async () => {
  const line = await begin('lever', 'late-captcha');
  await expect(panel.getByText('The page asks for a check. Do it there')).toBeVisible();
  expect(sent).toEqual([]);
  await (
    await tabOf('lever', 'late-captcha')
  )
    .getByRole('button', { name: 'I am a person' })
    .click();
  await expect.poll(() => states(line)).toEqual(['submitting', 'applied']);
  expect(sent).toHaveLength(1);
});

test('Stop in the middle: nothing is sent, and the next one does not start', async () => {
  let letGo = () => {};
  rolish.hold = { state: 'submitting', until: new Promise((done) => (letGo = done)) };
  const line = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  const next = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  await turnOn('greenhouse');
  await expect(panel.getByText('About to send')).toBeVisible();
  await shot('running');
  // It is there on every tab.
  await panel.getByRole('tab', { name: 'Answers' }).click();
  await panel.getByRole('button', { name: 'Stop applying to Brindlecart' }).click();
  await panel.waitForTimeout(300);
  letGo();
  await expect.poll(() => states(line)).toEqual(['submitting', 'stopped']);
  await panel.getByRole('tab', { name: 'Apply' }).click();
  await expect(panel.getByText('Stopped. Nothing starts by itself.')).toBeVisible();
  await expect(panel.getByText('Waiting: 1')).toBeVisible();
  await shot('stopped');
  expect(sent).toEqual([]);
  expect(next.state).toBe('approved');
});

test('Stop on the page itself', async () => {
  let letGo = () => {};
  rolish.hold = { state: 'submitting', until: new Promise((done) => (letGo = done)) };
  const line = await begin('ashby', 'ok');
  const tab = await tabOf('ashby', 'ok');
  await expect(tab.getByText('Rolish is about to send it')).toBeVisible();
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'on-the-page.png') });
  await tab.getByRole('button', { name: 'Stop' }).click();
  await expect(tab.getByText('Stopped. Nothing was sent')).toBeVisible();
  letGo();
  await expect.poll(() => line.reports.at(-1)?.state).toBe('stopped');
  expect(sent).toEqual([]);
});

/** Chrome puts the worker to sleep whenever it likes. This does it now. */
async function sleep(): Promise<void> {
  const session = await context.newCDPSession(panel);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await session.detach();
}

test('the worker is put to sleep after the press: still sent once, and confirmed', async () => {
  const line = await begin('lever', 'late-captcha');
  await expect(panel.getByText('The page asks for a check. Do it there')).toBeVisible();
  await sleep();
  await (
    await tabOf('lever', 'late-captcha')
  )
    .getByRole('button', { name: 'I am a person' })
    .click();
  await expect.poll(() => states(line)).toEqual(['submitting', 'applied']);
  expect(sent).toHaveLength(1);
});

test('the worker is put to sleep while it tells Rolish: nothing is pressed', async () => {
  let letGo = () => {};
  rolish.hold = { state: 'submitting', until: new Promise((done) => (letGo = done)) };
  const line = await begin('greenhouse', 'ok');
  await expect(panel.getByText('About to send')).toBeVisible();
  await sleep();
  rolish.hold = null;
  letGo();
  // The page's next sign of life wakes it, and it finds where things stood.
  await expect.poll(() => line.reports.at(-1)?.state, { timeout: 20_000 }).toBe('stopped');
  await expect(panel.getByText('It was cut off before sending. Nothing was sent.')).toBeVisible();
  expect(sent).toEqual([]);
});

test('two approved: one after the other, each once', async () => {
  const first = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  const second = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  await turnOn('greenhouse');
  await expect.poll(() => states(second), { timeout: 20_000 }).toEqual(['submitting', 'applied']);
  expect(states(first)).toEqual(['submitting', 'applied']);
  expect(sent).toHaveLength(2);
});

test('a site is off until its rules are read, and can be switched off again', async () => {
  rolish.approve('naukri', addressOf('naukri', 'ok'));
  await expect(panel.getByRole('heading', { name: 'Rolish can apply for you' })).toBeVisible();
  await shot('all-off');
  await switchOf('naukri').click();
  await expect(panel.getByText(/could limit or close your account/)).toBeVisible();
  await expect(switchOf('naukri')).not.toBeChecked();
  await shot('site-rules');
  await panel.getByRole('button', { name: 'Not now' }).click();
  await expect(panel.getByText(/could limit or close your account/)).toHaveCount(0);
  await turnOn('lever');
  await shot('waiting-nothing');
  await switchOf('lever').click();
  await expect(switchOf('lever')).not.toBeChecked();
  expect(context.pages()).toHaveLength(1);
});

test('a required yes or no is asked, and nothing is pressed', async () => {
  const line = await begin('ashby', 'buttons');
  await expect
    .poll(() => line.reports)
    .toEqual([
      {
        ...{ state: 'needs_you', reason: 'question' },
        questions: [{ question: NIGHTS, options: ['Yes', 'No'] }],
      },
    ]);
  const tab = await tabOf('ashby', 'buttons');
  // The one that was answered is pressed in, the one that was not is as it was.
  await expect(tab.locator('[data-field-path="9d3a"] [aria-pressed=true]')).toHaveText('Yes');
  await expect(tab.locator('[data-field-path="9d3b"] [aria-pressed=true]')).toHaveCount(0);
  expect(sent).toEqual([]);
});

for (const [site, variant] of [
  ['greenhouse', 'buttons'],
  ['lever', 'buttons'],
  ['greenhouse', 'second-file'],
  ['lever', 'second-file'],
  ['ashby', 'second-file'],
] as const) {
  test(`${site}: ${variant} that must be answered is left to the person`, async () => {
    const line = await begin(site, variant);
    await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'changed_page' }]);
    await expect(panel.getByText(/something Rolish cannot put in/)).toBeVisible();
    expect(sent).toEqual([]);
  });
}

test('the sign stays on one line in a narrow window', async () => {
  let letGo = () => {};
  rolish.hold = { state: 'submitting', until: new Promise((done) => (letGo = done)) };
  await begin('ashby', 'ok');
  const tab = await tabOf('ashby', 'ok');
  await expect(tab.getByText('Rolish is about to send it')).toBeVisible();
  for (const width of [320, 380, 1000]) {
    await tab.setViewportSize({ width, height: 700 });
    const box = await tab.locator('rolish-sign').boundingBox();
    expect(box?.height).toBe(40);
    expect(box?.x).toBeGreaterThanOrEqual(12);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width - 12);
    if (SHOTS && width === 320) await tab.screenshot({ path: join(SHOTS, 'sign-narrow.png') });
  }
  letGo();
});

/** What the panel asked Chrome for, answered here in Chrome's place. */
async function answerChrome(isAllowed: boolean): Promise<() => Promise<unknown>> {
  await panel.evaluate((answer) => {
    const asked: unknown[] = [];
    Object.assign(globalThis, { asked });
    chrome.permissions.request = ((it: unknown) => {
      asked.push(it);
      return Promise.resolve(answer);
    }) as typeof chrome.permissions.request;
  }, isAllowed);
  return () => panel.evaluate(() => (globalThis as { asked?: unknown }).asked);
}
test('one switch for company pages asks Chrome once for all three', async () => {
  const asked = await answerChrome(true);
  await turnOn('greenhouse');
  await expect(panel.getByText('Greenhouse, Lever, Ashby')).toBeVisible();
  expect(await asked()).toEqual([
    {
      origins: ['https://*.greenhouse.io/*', 'https://*.lever.co/*', 'https://*.ashbyhq.com/*'],
    },
  ]);
});
test('when Chrome’s question is declined the switch stays off', async () => {
  await answerChrome(false);
  const line = rolish.approve('lever', addressOf('lever', 'ok'));
  await switchOf('lever').click();
  await panel.getByRole('button', { name: 'Turn on' }).click();
  await expect(panel.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
  await expect(switchOf('lever')).not.toBeChecked();
  expect(line.reports).toEqual([]);
});

test.describe('one that was pressed before', () => {
  const answers = [{ question: QUESTION, answer: 'Pune office' }];

  test('goes on in the open form with the new answer', async () => {
    const line = await begin('naukri', 'question');
    await expect.poll(() => states(line)).toEqual(['submitting', 'needs_you']);
    await expect(panel.getByText(QUESTION)).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Open the page' })).toBeVisible();
    rolish.answer(line, answers);
    // They come back to the panel.
    await panel.bringToFront();
    await panel.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => states(line)).toEqual(['submitting', 'needs_you', 'applied']);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ [QUESTION]: 'Pune office' });
    await expect(panel.getByText('Applied', { exact: true })).toBeVisible();
  });

  test('without the form it is looked at, and never pressed again', async () => {
    const line = rolish.approve('naukri', addressOf('naukri', 'ok'), { resumed: true });
    await turnOn('naukri');
    const tab = await tabOf('naukri', 'ok');
    await tab.evaluate(() => {
      const button = document.querySelector('#apply-button') as HTMLElement;
      button.addEventListener('click', () => (document.title = 'PRESSED'));
    });
    await expect(tab.getByText('Rolish is carrying on here')).toBeVisible();
    await expect.poll(() => states(line), { timeout: 30_000 }).toEqual(['unconfirmed']);
    expect(await tab.title()).not.toBe('PRESSED');
    expect(sent).toEqual([]);
  });

  test('is "applied" when the page says so by now', async () => {
    const line = rolish.approve('naukri', addressOf('naukri', 'already'), { resumed: true });
    await turnOn('naukri');
    await expect
      .poll(() => line.reports)
      .toEqual([{ state: 'applied', proof: 'Naukri says you have applied' }]);
  });
});
