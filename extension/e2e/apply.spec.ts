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
import type { Report, RunnerSite } from '../panel/apply/contract';
import { APPLY_SITES, HELPED_KEYS, placeOf } from '../panel/apply/sites';
import { answerProfile, newProfile, today, type Profile } from './profile';
import { startRolish, TOKEN, type FakeRolish } from './fake-rolish';
import { addressOf, CITIES, NIGHTS, pageAt, QUESTION, YEARS, type Variant } from './forms';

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
/** Their Naukri profile, of which only the resume may ever be touched. */
let profile: Profile;

test.beforeEach(async () => {
  rolish = await startRolish();
  sent = [];
  strays = [];
  profile = newProfile();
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
    if (await answerProfile(route, profile)) return;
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
  expect(profile.touched).toEqual([]);
});

const worker = async () =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const NAMES = {
  ...{ greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', naukri: 'Naukri' },
  ...{ linkedin: 'LinkedIn', indeed: 'Indeed' },
} as const;
/** The sites whose form we know. */
type Known = keyof typeof NAMES;
const KNOWN = Object.keys(NAMES) as Known[];
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await panel.bringToFront();
  await panel.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
}
/** What the panel says of a site. */
const lineOf = (site: RunnerSite) =>
  panel.locator('.site').filter({ has: panel.getByText(placeOf(site).name, { exact: true }) });
/** They come back to the panel, which then asks Rolish again. */
const comeBack = () => panel.evaluate(() => window.dispatchEvent(new Event('focus')));
/** Switched on in Rolish. The panel has no switch of its own. */
async function turnOn(site: RunnerSite): Promise<void> {
  for (const it of placeOf(site).sites) rolish.on.add(it);
  await panel.bringToFront();
  await comeBack();
  await expect(lineOf(site)).toBeVisible();
}
/** One approved application, and the site switched on: it starts by itself. `isFirst`: none has gone through there. */
async function begin(site: RunnerSite, variant: Variant, isFirst = false) {
  if (isFirst) rolish.proven.clear();
  const line = rolish.approve(site, addressOf(site, variant));
  await turnOn(site);
  return line;
}
const tabOf = async (site: RunnerSite, variant: Variant): Promise<Page> => {
  const find = () => context.pages().find((page) => page.url() === addressOf(site, variant));
  await expect.poll(find).toBeTruthy();
  return find() as Page;
};
/** The last press, where it is theirs. */
async function pressAsThem(name: string | RegExp): Promise<Page> {
  const tab = await signed(/yourself/);
  await tab.getByRole('button', { name, exact: true }).click();
  return tab;
}
/** The tab in which the sign says this. */
async function signed(words: string | RegExp): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(
      async () => {
        for (const tab of context.pages()) {
          if (
            tab !== panel &&
            (await tab
              .getByText(words)
              .count()
              .catch(() => 0)) > 0
          )
            found = tab;
        }
        return found !== undefined;
      },
      { timeout: 25_000 },
    )
    .toBe(true);
  return found as Page;
}
const sendOnIndeed = () => pressAsThem('Submit your application');
/** What Rolish hears before a site has it: on Indeed the last press is always theirs. */
const before = (site: RunnerSite) => (site === 'indeed' ? 'needs_you' : 'submitting');
const states = (line: { reports: Report[] }) => line.reports.map(({ state }) => state);

for (const site of KNOWN) {
  test.describe(NAMES[site], () => {
    test('fills in the form, sends it once and sees the confirmation', async () => {
      const line = await begin(site, 'ok');
      if (site === 'indeed') await sendOnIndeed();
      await expect.poll(() => states(line), { timeout: 20_000 }).toEqual([before(site), 'applied']);
      expect(sent).toHaveLength(1);
      const file = 'Meera-Sample-Resume.pdf';
      const expected: Record<Known, Record<string, unknown>> = {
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
        linkedin: {
          ...{ email: 'meera@example.com', 'x-phoneNumber-country': 'India (+91)', q1: '30 days' },
          ...{ 'x-phoneNumber-nationalNumber': '9876543210', years: '4', follow: false },
          city: 'Bengaluru, Karnataka, India',
          chosen: 'Meera-Sample-Resume-Brindlecart.pdf',
        },
        indeed: {
          ...{ first: 'Meera', last: 'Sample', email: 'meera@example.com', q1: '30 days' },
          ...{ phone: '+919876543210', years: '4' },
          chosen: 'Meera-Sample-Resume-Brindlecart.pdf',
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
      await expect.poll(() => line.reports.at(-1), { timeout: 20_000 }).toEqual(asked);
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
      if (site === 'indeed') await sendOnIndeed();
      if (site === 'indeed') {
        // They pressed, and they see it. Until the site says so, it stays with them.
        await expect.poll(() => sent.length).toBe(1);
        await panel.waitForTimeout(1500);
        expect(line.reports).toEqual([{ state: 'needs_you', reason: 'send' }]);
        return;
      }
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
      test.skip(site === 'indeed', 'It is never pressed there.');
      rolish.refuse = 'submitting';
      const line = await begin(site, 'ok');
      await expect.poll(() => states(line), { timeout: 20_000 }).toEqual(['stopped']);
      await expect(panel.getByText(/could not be reached, so nothing was sent/)).toBeVisible();
      expect(sent).toEqual([]);
    });
  });
}

test('a limit switches the site off', async () => {
  const line = await begin('naukri', 'limit');
  await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'blocked' }]);
  await expect(lineOf('naukri')).toContainText('Stopped: the site said stop.');
  await expect(panel.getByText('The site said stop, so Rolish switched it off.')).toBeVisible();
  await shot('site-stopped');
});

test('a job on the company’s own site is left to the person', async () => {
  const line = await begin('naukri', 'elsewhere');
  await expect
    .poll(() => line.reports, { timeout: 20_000 })
    .toEqual([{ state: 'needs_you', reason: 'other_site' }]);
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
  await expect(panel.getByText('Paused. Nothing starts by itself.')).toBeVisible();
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

test('with no site on it says where to choose, and nothing starts', async () => {
  const line = rolish.approve('naukri', addressOf('naukri', 'ok'));
  await panel.bringToFront();
  await comeBack();
  await expect(panel.getByRole('heading', { name: 'Choose sites in Rolish' })).toBeVisible();
  await expect(panel.getByRole('switch')).toHaveCount(0);
  await shot('nothing-on');
  const opened = context.waitForEvent('page');
  await panel.getByRole('button', { name: 'Choose sites' }).click();
  expect((await opened).url()).toContain('/ready/sites');
  expect(line.state).toBe('approved');
  expect(context.pages()).toHaveLength(2);
});

test('switched off in Rolish on another device, the next one does not start', async () => {
  await turnOn('greenhouse');
  rolish.on.clear();
  const line = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  await (await worker()).evaluate(() => chrome.storage.session.remove('apply:asked'));
  await comeBack();
  await expect(panel.getByRole('heading', { name: 'Choose sites in Rolish' })).toBeVisible();
  await panel.waitForTimeout(1000);
  expect(line.state).toBe('approved');
});

test('Pause everything, and go on', async () => {
  await turnOn('greenhouse');
  await turnOn('naukri');
  await shot('waiting-nothing');
  await panel.getByRole('button', { name: 'Pause everything' }).click();
  await expect(panel.getByText('Paused. Nothing starts by itself.')).toBeVisible();
  const line = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  await comeBack();
  await panel.waitForTimeout(1000);
  expect(line.state).toBe('approved');
  await panel.getByRole('button', { name: 'Go on' }).click();
  await expect.poll(() => states(line), { timeout: 20_000 }).toEqual(['submitting', 'applied']);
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

/** Chrome has not allowed these yet, neither for the panel nor for the runner. */
async function forbid(site: RunnerSite, answer: boolean): Promise<() => Promise<unknown>> {
  const forbidden = placeOf(site).sites.flatMap((it) => [...APPLY_SITES[it].origins]);
  const change = ({ forbidden, answer }: { forbidden: string[]; answer: boolean }) => {
    const here = globalThis as { asked?: unknown[]; isAllowed?: boolean };
    here.asked = [];
    const contains = chrome.permissions.contains.bind(chrome.permissions);
    chrome.permissions.contains = (async (it: { origins?: string[] }) =>
      !here.isAllowed && it.origins?.some((origin) => forbidden.includes(origin))
        ? false
        : contains(it)) as typeof chrome.permissions.contains;
    chrome.permissions.request = (async (it: unknown) => {
      here.asked?.push(it);
      here.isAllowed = answer;
      return answer;
    }) as typeof chrome.permissions.request;
  };
  await panel.evaluate(change, { forbidden, answer });
  await (await worker()).evaluate(change, { forbidden, answer });
  return () => panel.evaluate(() => (globalThis as { asked?: unknown }).asked);
}
test('a site that Chrome has not allowed is asked for in the panel, and waits', async () => {
  const asked = await forbid('greenhouse', true);
  const line = rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
  rolish.on.add('naukri');
  await turnOn('greenhouse');
  await expect(lineOf('naukri')).toContainText('Ready.');
  // Read again, now that Chrome answers differently.
  await (await worker()).evaluate(() => chrome.storage.local.set({ 'apply:pause': null }));
  await expect(lineOf('greenhouse')).toContainText('Chrome has not allowed it yet.');
  await shot('allow-in-chrome');
  expect(line.state).toBe('approved');
  await (
    await worker()
  ).evaluate(() => void ((globalThis as { isAllowed?: boolean }).isAllowed = true));
  await panel.getByRole('button', { name: 'Allow Company career pages in Chrome' }).click();
  // One question for all three.
  expect(await asked()).toEqual([
    {
      origins: ['https://*.greenhouse.io/*', 'https://*.lever.co/*', 'https://*.ashbyhq.com/*'],
    },
  ]);
  await expect(lineOf('greenhouse')).toContainText('Ready.');
  await expect.poll(() => states(line), { timeout: 20_000 }).toEqual(['submitting', 'applied']);
});
test('when Chrome’s question is declined nothing starts', async () => {
  await forbid('lever', false);
  const line = rolish.approve('lever', addressOf('lever', 'ok'));
  await turnOn('lever');
  await (await worker()).evaluate(() => chrome.storage.local.set({ 'apply:pause': null }));
  const allow = panel.getByRole('button', { name: 'Allow Company career pages in Chrome' });
  await allow.click();
  await panel.waitForTimeout(1000);
  await expect(allow).toBeVisible();
  expect(line.state).toBe('approved');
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

test.describe('the first one on a portal', () => {
  test('is filled in, and the last press is theirs. The second goes by itself', async () => {
    const first = await begin('linkedin', 'ok', true);
    const second = rolish.approve('linkedin', addressOf('linkedin', 'ok'));
    const tab = await signed('Check it, then press send yourself');
    await expect(
      panel.getByText('Filled in. Check the page, then press send yourself.'),
    ).toBeVisible();
    await panel.waitForTimeout(1500);
    expect(sent).toEqual([]);
    expect(first.reports).toEqual([{ state: 'needs_you', reason: 'send' }]);
    expect(second.state).toBe('approved');
    await shot('first-one');
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'first-one-on-the-page.png') });
    await tab.getByRole('button', { name: 'Submit application' }).click();
    await expect.poll(() => states(first)).toEqual(['needs_you', 'applied']);
    await expect.poll(() => states(second), { timeout: 25_000 }).toEqual(['submitting', 'applied']);
    expect(sent).toHaveLength(2);
  });

  test('on Naukri they press Apply, and Rolish answers the questions', async () => {
    const line = await begin('naukri', 'ok', true);
    const tab = await signed('Press Apply yourself, Rolish does the rest');
    expect(sent).toEqual([]);
    await tab.locator('#apply-button').click();
    await expect.poll(() => states(line), { timeout: 20_000 }).toEqual(['needs_you', 'applied']);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ 'What is your notice period?': '30 days' });
  });

  test('on Naukri, Stop after their press ends the answering', async () => {
    const line = await begin('naukri', 'question', true);
    const tab = await signed('Press Apply yourself, Rolish does the rest');
    await tab.getByRole('button', { name: 'Stop' }).click();
    await expect(tab.getByText('Stopped. Look if it was sent')).toBeVisible();
    await tab.locator('#apply-button').click();
    await tab.waitForTimeout(2000);
    await expect(tab.locator('.botMsg')).toHaveCount(1);
    expect(states(line)).toEqual(['needs_you']);
  });

  test('left alone nothing is sent, and no other form opens over it', async () => {
    await turnOn('greenhouse');
    const line = await begin('linkedin', 'ok', true);
    await signed('Check it, then press send yourself');
    await expect.poll(() => line.state).toBe('needs_you');
    rolish.approve('greenhouse', addressOf('greenhouse', 'ok'));
    await panel.waitForTimeout(8000);
    expect(states(line)).toEqual(['needs_you']);
    expect(sent).toEqual([]);
    expect(context.pages()).toHaveLength(2);
    await expect(panel.getByText('Finish the open page first.')).toBeVisible();
  });
});

for (const site of ['linkedin', 'indeed'] as const) {
  test(`${NAMES[site]}: a step that takes only their hand waits for it`, async () => {
    const line = await begin(site, 'hand');
    const words = 'Read this, then press the button yourself';
    const tab = await signed(words);
    await expect(panel.getByText('Press the button on the page to go on')).toBeVisible();
    await tab.locator('#go,[data-testid=continue-button]').click();
    await expect(tab.getByText(words)).toHaveCount(0);
    expect(line.reports).toEqual([]);
    expect(sent).toEqual([]);
  });

  test(`${NAMES[site]}: an answer that the site refuses is asked again`, async () => {
    const line = await begin(site, 'refused');
    await expect
      .poll(() => line.reports, { timeout: 25_000 })
      .toEqual([{ state: 'needs_you', reason: 'question', questions: [{ question: YEARS }] }]);
    expect(sent).toEqual([]);
  });

  test(`${NAMES[site]}: the company page is followed when it is one of ours`, async () => {
    const line = rolish.approve(site, addressOf(site, 'follow'));
    const on = site === 'indeed' ? 'lever' : 'greenhouse';
    rolish.on.add(on);
    await turnOn(site);
    await expect.poll(() => states(line), { timeout: 25_000 }).toEqual(['submitting', 'applied']);
    // It counts for the page that the form is on.
    for (const report of line.reports) expect(report).toMatchObject({ appliedOn: on });
    expect(sent).toHaveLength(1);
  });

  test(`${NAMES[site]}: another company page is left to the person`, async () => {
    const line = await begin(site, 'elsewhere');
    await expect
      .poll(() => line.reports, { timeout: 20_000 })
      .toEqual([{ state: 'needs_you', reason: 'other_site' }]);
  });

  test(`${NAMES[site]}: a page that says "applied" is not applied to again`, async () => {
    const line = await begin(site, 'already');
    await expect.poll(() => states(line)).toEqual(['applied']);
    expect(sent).toEqual([]);
  });

  for (const variant of ['buttons', 'second-file', 'no-resume'] as const) {
    test(`${NAMES[site]}: ${variant} is left to the person`, async () => {
      const line = await begin(site, variant);
      await expect
        .poll(() => line.reports, { timeout: 25_000 })
        .toEqual([{ state: 'needs_you', reason: 'changed_page' }]);
      expect(sent).toEqual([]);
    });
  }
}

for (const variant of ['shadow', 'reminder'] as const) {
  test(`LinkedIn: ${variant}`, async () => {
    const line = await begin('linkedin', variant);
    if (variant === 'reminder') await pressAsThem('Continue applying');
    await expect.poll(() => states(line), { timeout: 25_000 }).toEqual(['submitting', 'applied']);
    expect(sent).toHaveLength(1);
  });
}

test('a company page in a new tab is followed, and a switched-off one is not', async () => {
  const line = await begin('naukri', 'follow-tab');
  await expect
    .poll(() => line.reports, { timeout: 20_000 })
    .toEqual([{ state: 'needs_you', reason: 'other_site' }]);
  await turnOn('greenhouse');
  const next = rolish.approve('naukri', addressOf('naukri', 'follow-tab'));
  await panel.reload();
  await panel.getByRole('tab', { name: 'Apply' }).click();
  await expect.poll(() => states(next), { timeout: 25_000 }).toEqual(['submitting', 'applied']);
  expect(sent).toHaveLength(1);
});

test('enough for a day is enough', async () => {
  rolish.full.add('linkedin');
  const line = rolish.approve('linkedin', addressOf('linkedin', 'ok'));
  await turnOn('linkedin');
  await expect(lineOf('linkedin')).toContainText('Enough for today. It goes on tomorrow.');
  await shot('enough-for-today');
  await panel.waitForTimeout(1000);
  expect(line.state).toBe('approved');
  expect(context.pages()).toHaveLength(1);
});

test.describe('a site whose form we do not know', () => {
  const left = { state: 'needs_you', reason: 'by_hand' };
  const HELP = 'Press Apply, Rolish helps you fill in';

  for (const site of HELPED_KEYS) {
    test(`${placeOf(site).name}: they apply, Rolish fills in what is certain, and asks`, async () => {
      const line = await begin(site, 'ok');
      const tab = await signed(HELP);
      await expect.poll(() => line.reports).toEqual([left]);
      // Nothing before their press, and never the search or the mail form.
      await tab.waitForTimeout(800);
      for (const input of await tab.locator('input').all()) await expect(input).toHaveValue('');
      await tab.getByRole('button', { name: 'Apply now' }).click();
      await expect(tab.getByLabel('Full name')).toHaveValue('Meera Sample');
      await expect(tab.getByText('1 left for you. Check the rest')).toBeVisible();
      // Their account's own words stay.
      await expect(tab.locator('[name=mail]')).toHaveValue('account@example.com');
      await expect(tab.locator('[name=mob]')).toHaveValue('9876543210');
      await expect(tab.locator('[name=place]')).toHaveValue('Bengaluru');
      await expect(tab.locator('[name=where]')).toHaveValue('');
      await expect(tab.locator('[name=alert]')).toHaveValue('');
      await tab.waitForTimeout(1200);
      // The step is theirs to turn.
      await expect(tab.locator('#step-1')).toBeVisible();
      await tab.getByRole('button', { name: 'Next' }).click();
      await expect(tab.locator('[name=notice]')).toHaveValue('1 month');
      await expect(tab.locator('[name=ctc]')).toHaveValue('24.5');
      await expect(tab.locator('[name=letter]')).toHaveValue('I have run returns for small shops.');
      await expect(tab.getByText('2 left for you. Check the rest')).toBeVisible();
      for (const name of ['want', 'gender']) {
        await expect(tab.locator(`[name=${name}]`)).toHaveValue('');
        await expect(tab.locator(`[name=${name}]`)).toHaveCSS('outline-style', 'dashed');
      }
      if (SHOTS && site === 'foundit') await tab.screenshot({ path: join(SHOTS, 'help.png') });
      expect(sent).toEqual([]);
      await tab.locator('[name=want]').fill('30 lakh');
      await tab.locator('[name=gender]').selectOption('Woman');
      await expect(tab.getByText('Check it, then send it yourself')).toBeVisible();
      await tab.getByRole('button', { name: 'Submit' }).click();
      await expect(tab.getByText('Did it go through?')).toBeVisible();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ cv: 'Meera-Sample-Resume-Brindlecart.pdf', photo: '' });
      expect(line.reports).toEqual([left]);
      if (SHOTS && site === 'foundit') await tab.screenshot({ path: join(SHOTS, 'went.png') });
      if (site === 'foundit') await shot('went-in-the-panel');
      await tab.getByRole('button', { name: 'Yes' }).click();
      await expect.poll(() => line.reports).toEqual([left, { state: 'sent_by_person' }]);
      await expect(tab.getByText('Applied', { exact: true })).toBeVisible();
      await expect(panel.getByText('Applied, as you said')).toBeVisible();
    });
  }

  test('one press without a form: asked, not yet, and yes in the panel', async () => {
    const line = await begin('instahyre', 'one-press');
    const tab = await signed(HELP);
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await expect(tab.getByText('Did it go through?')).toBeVisible();
    await tab.getByRole('button', { name: 'Not yet' }).click();
    await expect(tab.getByText(HELP)).toBeVisible();
    await panel.getByRole('button', { name: 'Not yet' }).click();
    await expect(panel.getByText('Not sent yet. Apply there yourself.')).toBeVisible();
    expect(line.reports).toEqual([left]);
    await panel.getByRole('button', { name: 'I sent it' }).click();
    await expect.poll(() => line.reports).toEqual([left, { state: 'sent_by_person' }]);
  });

  test('the form in a new tab behind their press is helped too', async () => {
    await begin('hirist', 'follow-tab');
    const tab = await signed(HELP);
    const opened = context.waitForEvent('page');
    await tab.getByRole('button', { name: 'Apply now' }).click();
    const form = await opened;
    await expect(form.getByLabel('Full name')).toHaveValue('Meera Sample');
  });

  test('the company’s own page behind their press counts for that page', async () => {
    rolish.on.add('greenhouse');
    const line = await begin('cutshort', 'follow');
    const tab = await signed(HELP);
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await expect(tab.locator('#email')).toHaveValue('meera@example.com');
    await tab.waitForTimeout(1500);
    expect(sent).toEqual([]);
    expect(line.reports).toEqual([left]);
    await panel.getByRole('button', { name: /^Yes/ }).click();
    await expect
      .poll(() => line.reports.at(-1))
      .toEqual({ state: 'sent_by_person', appliedOn: 'greenhouse' });
  });

  test('a sign-in in between is theirs, and nothing is typed into it', async () => {
    await begin('apna', 'sign-in-first');
    const tab = await signed(HELP);
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await expect(tab.getByText('Over to you: this page needs you')).toBeVisible();
    await tab.waitForTimeout(1000);
    await expect(tab.locator('[name=login]')).toHaveValue('');
    await tab.locator('#in').click();
    await expect(tab.getByLabel('Full name')).toHaveValue('Meera Sample');
  });

  test('nothing is filled in while a check for a person is in sight', async () => {
    const line = await begin('timesjobs', 'captcha');
    await expect.poll(() => line.reports).toEqual([left]);
    const tab = await signed('Over to you: this page needs you');
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await tab.waitForTimeout(1500);
    await expect(tab.getByLabel('Full name')).toHaveValue('');
  });

  test('a site that says stop is off there too', async () => {
    const line = await begin('wellfound', 'limit');
    await expect.poll(() => line.reports).toEqual([{ state: 'needs_you', reason: 'blocked' }]);
    await expect(lineOf('wellfound')).toContainText('Stopped: the site said stop.');
  });

  test('Stop on the page ends the help', async () => {
    const line = await begin('shine', 'ok');
    const tab = await signed(HELP);
    await expect.poll(() => line.reports).toEqual([left]);
    await tab.getByRole('button', { name: 'Stop' }).click();
    await expect(tab.getByText('Rolish has stopped helping here')).toBeVisible();
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await tab.waitForTimeout(1000);
    await expect(tab.getByLabel('Full name')).toHaveValue('');
    await expect(panel.getByText('Paused. Nothing starts by itself.')).toBeVisible();
  });
});

test('a changed page can be copied for us, without anything that is theirs', async () => {
  await panel.evaluate(() => {
    navigator.clipboard.writeText = (text: string) => {
      document.title = text;
      return Promise.resolve();
    };
  });
  await begin('linkedin', 'buttons');
  const copy = panel.getByRole('button', { name: 'Copy form details, to send to Rolish' });
  await expect(copy).toBeVisible({ timeout: 25_000 });
  await shot('changed-page');
  await copy.click();
  const text = await panel.title();
  expect(text).toContain('Site: LinkedIn');
  expect(text).toContain(NIGHTS);
  expect(text).toContain('How many years');
  expect(text).not.toMatch(/Meera|Sample|example\.com|9876543210|Brindlecart-?\.pdf/);
});

test.describe('the resume on their Naukri profile', () => {
  const OURS = 'Meera-Sample-Resume.pdf';
  const USUAL = 'Meera_CV_2024.pdf';
  const start = async (kind: Profile['kind'], variant: Variant = 'ok', isFirst = false) => {
    profile = newProfile(kind);
    rolish.updates = true;
    return begin('naukri', variant, isFirst);
  };
  const names = () => profile.uploads.map(({ name }) => name);

  for (const kind of ['ok', 'quiet', 'words-only'] as const) {
    test(`${kind}: replaced and seen, then applied, then their usual one back`, async () => {
      test.slow();
      const line = await start(kind);
      if (kind === 'ok') {
        await signed('Rolish is updating your resume here');
        await shot('resume-going-on');
      }
      await expect
        .poll(() => states(line), { timeout: 60_000 })
        .toEqual(['updating_resume', 'resume_ready', 'submitting', 'applied']);
      expect(line.reports[1]).toMatchObject({ fileName: OURS, shownDate: today() });
      expect(sent).toHaveLength(1);
      await expect.poll(() => rolish.restores, { timeout: 60_000 }).toHaveLength(1);
      expect(rolish.restores[0]).toMatchObject({ state: 'restored', fileName: USUAL });
      // Twice, and no more: the job's one, and theirs. They are different files.
      expect(names()).toEqual([OURS, USUAL]);
      expect(new Set(profile.uploads.map(({ size }) => size)).size).toBe(2);
      await expect(panel.getByText('Your usual resume is back on Naukri.')).toBeVisible();
      if (kind === 'ok') await shot('usual-resume-back');
    });
  }

  for (const kind of ['ignores', 'forgets', 'refuses', 'changed'] as const) {
    test(`${kind}: not seen there, so not applied`, async () => {
      test.slow();
      const line = await start(kind);
      await expect
        .poll(() => line.reports, { timeout: 90_000 })
        .toEqual([
          { state: 'updating_resume' },
          { state: 'needs_you', reason: 'resume_not_updated' },
        ]);
      expect(names()).toEqual(kind === 'changed' ? [] : [OURS]);
      expect(sent).toEqual([]);
      await expect(
        panel.getByText('Naukri does not show the new resume. Nothing was sent.'),
      ).toBeVisible();
      if (kind !== 'changed') return;
      await panel.evaluate(() => {
        navigator.clipboard.writeText = (text: string) => {
          document.title = text;
          return Promise.resolve();
        };
      });
      await panel.getByRole('button', { name: /^Copy form details/ }).click();
      const text = await panel.title();
      expect(text).toContain('Site: Naukri, profile');
      expect(text).not.toMatch(/Meera|payments|Checkout/);
      await shot('resume-not-updated');
    });
  }

  for (const [kind, reason] of [
    ['sign-in', 'sign_in'],
    ['code', 'code'],
    ['warning', 'blocked'],
  ] as const) {
    test(`${kind} on the profile: left to them, nothing is given or sent`, async () => {
      const line = await start(kind);
      await expect
        .poll(() => line.reports.at(-1), { timeout: 40_000 })
        .toEqual({ state: 'needs_you', reason });
      expect(names()).toEqual([]);
      expect(sent).toEqual([]);
    });
  }

  test('an older resume named in the chat: nothing more is answered, nothing goes', async () => {
    const line = await start('ok', 'other-resume');
    await signed('This names another resume. Do not send it');
    await expect.poll(() => states(line).at(-1), { timeout: 40_000 }).toBe('unconfirmed');
    expect(sent).toEqual([]);
  });

  test('a job on the company’s own site leaves the profile alone', async () => {
    const line = await start('ok', 'elsewhere');
    await expect.poll(() => states(line).at(-1), { timeout: 40_000 }).toBe('needs_you');
    expect(states(line)).not.toContain('updating_resume');
    expect(names()).toEqual([]);
  });

  test('stopped on the profile: nothing goes, and theirs comes back when they go on', async () => {
    test.slow();
    const line = await start('ignores');
    const tab = await signed('Rolish is updating your resume here');
    await expect.poll(names).toEqual([OURS]);
    await tab.getByRole('button', { name: 'Stop' }).click();
    await expect.poll(() => states(line)).toEqual(['updating_resume', 'stopped']);
    await expect(
      panel.getByText('Your usual resume goes back on Naukri when you go on.'),
    ).toBeVisible();
    profile.kind = 'ok';
    await panel.getByRole('button', { name: 'Go on', exact: true }).click();
    await expect.poll(() => rolish.restores, { timeout: 60_000 }).toHaveLength(1);
    expect(names()).toEqual([OURS, USUAL]);
    expect(sent).toEqual([]);
  });

  test('stopped by a question, then resumed: no second upload, no second press', async () => {
    test.slow();
    const line = await start('ok', 'question');
    await expect.poll(() => states(line).at(-1), { timeout: 60_000 }).toBe('needs_you');
    expect(names()).toEqual([OURS]);
    rolish.answer(line, [{ question: QUESTION, answer: CITIES[1] as string }]);
    await comeBack();
    await expect.poll(() => states(line).at(-1), { timeout: 40_000 }).toBe('applied');
    expect(states(line).filter((it) => it === 'updating_resume')).toHaveLength(1);
    expect(sent).toHaveLength(1);
    await expect.poll(names, { timeout: 60_000 }).toEqual([OURS, USUAL]);
  });

  test('one update alone, with no application', async () => {
    rolish.isTrying = true;
    await turnOn('naukri');
    await expect.poll(() => rolish.restores, { timeout: 60_000 }).toHaveLength(1);
    expect(names()).toEqual([OURS]);
    await expect(panel.getByText(/^The resume update works/)).toBeVisible();
    await shot('update-tried');
  });
});
