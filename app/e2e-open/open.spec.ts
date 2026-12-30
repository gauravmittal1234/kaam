import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '../e2e/test';
import {
  closeTour,
  expectNoSidewaysScroll,
  fictionalEmail,
  isPhone,
  nextPart,
  readSignInCode,
  requestCode,
  seedMatches,
  signInAsNew,
  startPitchFromJobs,
} from '../e2e/helpers';
import { closeSheet, openPanel } from '../e2e/pitch-panels';

const RESUME = readFileSync(path.join(__dirname, '../e2e/fixtures/resume.txt'), 'utf8');
const ROLE = 'Senior Product Manager, Checkout';
const bar = (page: Page) => page.getByRole('complementary', { name: 'Your plan' });
const upgrade = (page: Page) => page.getByTestId('upgrade');
let shot = 0;

/** What must be true on every screen, and a picture of it with `SHOTS=<folder>`. */
async function look(page: Page, name: string, { full = false } = {}): Promise<void> {
  await expectNoSidewaysScroll(page);
  const words = await page.locator('body').innerText();
  expect(words).not.toMatch(/private for now|invited email|private testing|not on sale/i);
  expect(words).not.toMatch(/(re)?connect (your )?gmail/i);
  if (!process.env.SHOTS) return;
  shot += 1;
  const width = page.viewportSize()?.width;
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${process.env.SHOTS}/${width}-${String(shot).padStart(2, '0')}-${name}.png`,
    fullPage: full,
  });
}

function runScript(...args: string[]): void {
  execFileSync('npx', ['tsx', ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

/** Ask for a code on the page that is open, and sign in with it. */
async function signInHere(page: Page, browser: Browser, baseURL: string, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('anybody can start, close the bar, and ask for a pass', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  await page.goto('/sign-in');
  await expect(page.getByText('This starts one, free.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', /\/terms\.html$/);
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
    'href',
    /\/privacy\.html$/,
  );
  await look(page, 'sign-in');
  await page.getByText('Hiring', { exact: true }).click();
  await expect(page.getByText('This starts one for your team, free.')).toBeVisible();
  await look(page, 'sign-in-hiring');

  await signInAsNew(page, browser, baseURL as string, 'open');
  await expect(bar(page)).toContainText('A pass adds 12 more pitches.');
  await look(page, 'home-new');
  // One line, and the bar under it still sticks to the top.
  expect((await bar(page).boundingBox())?.height).toBeLessThanOrEqual(44);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(page.getByRole('banner')).toBeInViewport();

  await page.goto('/home');
  await bar(page).getByRole('link', { name: 'See plans' }).click();
  await expect(page).toHaveURL(/\/plans\/choose$/);
  await expect(bar(page)).toHaveCount(0);
  await expect(upgrade(page)).toHaveCount(0);
  await look(page, 'choose', { full: true });

  await page.getByRole('button', { name: /30-day pass/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Payments open soon' });
  await expect(dialog).toContainText('₹999');
  await expect(dialog).toContainText('Nothing is charged now');
  await look(page, 'wish');
  await dialog.getByRole('button', { name: 'Tell me when it opens' }).click();
  await expect(page.getByText('We will tell you when it opens')).toBeVisible();
  await look(page, 'wished');
  await page.reload();
  await expect(page.getByText('We will tell you when it opens')).toBeVisible();

  // The page about their plan leads to the same place, and is no place for the bar either.
  await page.goto('/plans');
  await expect(bar(page)).toHaveCount(0);
  await expect(upgrade(page)).toHaveAttribute('href', '/plans/choose');
  await look(page, 'plans', { full: true });

  // Closed at once, and closed on the next page as the server draws it.
  await page.goto('/home');
  const kept = page.waitForResponse((response) => response.request().method() === 'POST');
  await bar(page).getByRole('button', { name: 'Close this for two weeks' }).click();
  await expect(bar(page)).toHaveCount(0);
  await kept;
  await page.goto('/matches');
  await expect(upgrade(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  expect(await (await page.request.get('/home')).text()).not.toContain('data-upgrade-bar');
  const cookie = (await page.context().cookies()).find(({ name }) =>
    name.endsWith('rolish_upgrade_closed'),
  );
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  const daysLeft = ((cookie?.expires ?? 0) - Date.now() / 1000) / 86_400;
  expect(Math.round(daysLeft)).toBe(14);

  // Staff see how many wait.
  const desk = await (await browser.newContext({ baseURL })).newPage();
  const staff = fictionalEmail('desk');
  runScript('scripts/staff.ts', 'add', staff, 'Desk', 'Sample');
  await requestCode(desk, staff);
  await desk.getByLabel('Code').fill(await readSignInCode(browser, baseURL as string, staff));
  await desk.getByRole('button', { name: 'Sign in' }).click();
  await expect(desk).toHaveURL(/\/staff$/);
  await desk.goto('/staff/plans');
  await expect(desk.getByTestId('plan-wishes').getByRole('row').nth(1)).toContainText(/[1-9]/);
  await look(desk, 'staff', { full: true });
});

test('a pass pressed on the website’s price page leads to choosing it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await page.goto('/sign-in?next=plans');
  await signInHere(page, browser, baseURL as string, fictionalEmail('pricing'));
  await expect(page).toHaveURL(/\/plans\/choose$/);
  await closeTour(page).catch(() => undefined);
  // Signed in already: at once.
  await page.goto('/sign-in?next=plans');
  await expect(page).toHaveURL(/\/plans\/choose$/);
  await page.goto('/sign-in');
  await expect(page).toHaveURL(/\/home$/);
  // Any other word, or an address, is not followed.
  for (const next of ['plan', 'https%3A%2F%2Fevil.example', '%2Fplans%2Fchoose']) {
    await page.goto(`/sign-in?next=${next}`);
    await expect(page).toHaveURL(/\/home$/);
  }
  const team = await (await browser.newContext({ baseURL })).newPage();
  await team.goto('/sign-in?as=hiring&next=plans');
  await signInHere(team, browser, baseURL as string, fictionalEmail('team'));
  // A new team says who it is first.
  await expect(team).toHaveURL(/\/hiring\/verify$/);
});

test('a new person goes from a resume to a pitch they send from their own Gmail', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(420_000);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Nothing leaves this computer: Gmail is a blank page here.
  await page
    .context()
    .route('https://mail.google.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Gmail</title>' }),
    );
  const email = await signInAsNew(page, browser, baseURL as string, 'walk');
  await page.goto('/onboarding');
  await look(page, 'onboarding');
  await page.getByText('Paste the text instead').click();
  await page.getByLabel('Resume text').fill(RESUME);
  await page.getByRole('button', { name: 'Read this text' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 60_000,
  });
  await look(page, 'check-profile');
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  await look(page, 'preferences-first');
  seedMatches(email);
  await page.goto('/home');
  await look(page, 'home');
  await page.goto('/matches');
  await expect(page.getByTestId('match-row').first()).toBeVisible();
  await look(page, 'matches');

  await startPitchFromJobs(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  await openPanel(page, 'People');
  const recipients = page.getByTestId('recipients');
  const add = recipients.getByRole('button', { name: 'Add someone' });
  if (await add.isVisible()) await add.click();
  await recipients.getByLabel('Who is this?').selectOption('hiring_manager');
  await recipients.getByLabel('Their name').fill('Priya Example');
  await recipients.getByLabel(/Their work email/).fill('priya.open@tidewater.example');
  await recipients.getByRole('button', { name: 'Add this person' }).click();
  await expect(recipients.getByTestId('recipient').first()).toBeVisible();
  await closeSheet(page);
  await look(page, 'pitch', { full: true });

  await page.getByTestId('send-to').click();
  const sheet = page.getByRole('dialog', { name: 'Send it from your email' });
  await expect(sheet.getByTestId('send-envelope')).toContainText('priya.open@tidewater.example');
  await expect(sheet.getByRole('link', { name: /case study as PDF/ })).toBeVisible();
  await expect(sheet.getByRole('link', { name: /resume as PDF/ })).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Another email app' })).toHaveAttribute(
    'href',
    /^mailto:priya\.open%40tidewater\.example\?cc=careers%40tidewater\.example&subject=/,
  );
  await look(page, 'send');
  const opening = page.waitForEvent('popup');
  await sheet.getByTestId('open-in-gmail').click();
  const gmail = new URL((await opening).url());
  expect(gmail.host + gmail.pathname).toBe('mail.google.com/mail/');
  expect(gmail.searchParams.get('to')).toBe('priya.open@tidewater.example');
  expect(gmail.searchParams.get('su')).toContain('An idea for your checkout team');
  expect(gmail.searchParams.get('body')).toContain('I cut checkout drop-off from 31% to 22%');
  const asked = page.getByRole('dialog', { name: 'Did you send it?' });
  await expect(asked).toContainText('Attach both files');
  await look(page, 'did-you-send');
  // "Not yet" goes back to where the email can be opened again.
  await asked.getByRole('button', { name: 'Not yet' }).click();
  await expect(sheet.getByTestId('open-in-gmail')).toBeVisible();
  await sheet.getByRole('button', { name: 'Copy' }).click();
  await asked.getByTestId('sent-by-hand').click();
  await expect(page.getByTestId('pitch-status')).toHaveText('Sent by you');
  await look(page, 'sent', { full: true });

  await page.goto('/tracker');
  await expect(page.getByTestId('tracker-row')).toContainText('Sent by you');
  await look(page, 'tracker');
  await page.getByTestId('tracker-row').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/tracker\/\d+$/);
  await look(page, 'application', { full: true });
  for (const [path, name] of [
    ['/home', 'home-later'],
    ['/messages', 'messages'],
    ['/prep/new', 'prep-new'],
    ['/preferences', 'preferences'],
    ['/account', 'account'],
    ['/how-it-works', 'how-it-works'],
  ] as const) {
    await page.goto(path);
    await look(page, name, { full: true });
  }
});

test('a new team sets up, posts a role and sees what a pass adds', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const at = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  await signInAsNew(page, browser, baseURL as string, 'team', 'hiring');
  // Nothing to buy for before the company is known.
  await expect(bar(page)).toHaveCount(0);
  await expect(upgrade(page)).toHaveCount(0);
  await look(page, 'hiring-new');
  await page.goto('/hiring/verify');
  await look(page, 'verify');
  const other = page.getByRole('button', { name: 'Use a different work email' });
  if (await other.isVisible()) await other.click();
  const form = page.getByTestId('verify-form');
  const work = `meera@open${at}.example`;
  await form.getByLabel('Your name').fill('Meera Example');
  await form.getByLabel('Your job title').fill('Head of Product');
  await form.getByLabel('Work email').fill(work);
  await form.getByRole('button', { name: 'Send code' }).click();
  await form.getByLabel('Company name').fill(`Quill ${at} (fictional)`);
  await form.getByRole('button', { name: 'Add company and send code' }).click();
  await page
    .getByTestId('code-form')
    .getByLabel('Code from the email')
    .fill(await readSignInCode(browser, baseURL as string, work));
  await page.getByRole('button', { name: 'Check my work email' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/new$/);
  await expect(bar(page)).toContainText('A pass adds 15 new roles.');
  await look(page, 'role-new');

  const role = page.getByTestId('role-form');
  await role.getByLabel('Role title').fill('Product Manager, Billing');
  await nextPart(page);
  await role.getByLabel('Where the work happens').selectOption('onsite');
  await role.getByLabel('Location').fill('Pune');
  await role.getByLabel('Experience from').fill('3');
  await role.getByLabel('Experience to').fill('6');
  await nextPart(page);
  await nextPart(page);
  await role.getByLabel('Description').fill('Own billing for small shops, end to end. '.repeat(8));
  await role.getByLabel('Skills').fill('Payments, SQL');
  await nextPart(page);
  await role.getByRole('button', { name: 'Post role' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 60_000 });
  await look(page, 'role-posted');
  // The four links of the website, for a team that is signed in.
  for (const [link, lands] of [
    ['/sign-in', /\/hiring$/],
    ['/sign-in?as=hiring', /\/hiring$/],
    ['/sign-in?as=hiring&next=plans', /\/hiring\/plans\/choose$/],
  ] as const) {
    await page.goto(link);
    await expect(page).toHaveURL(lands);
  }
  await page.goto('/hiring');
  await look(page, 'hiring-home');

  await upgrade(page).click();
  await expect(page).toHaveURL(/\/hiring\/plans\/choose$/);
  await expect(bar(page)).toHaveCount(0);
  if (isPhone(page)) await page.getByRole('button', { name: '90 days ₹7,499' }).click();
  await look(page, 'hiring-choose', { full: true });
  await page.getByRole('button', { name: /90-day team pass/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Payments open soon' });
  await expect(dialog).toContainText('₹7,499');
  await dialog.getByRole('button', { name: 'Tell me when it opens' }).click();
  await expect(page.getByText('We will tell you when it opens')).toBeVisible();
  await look(page, 'hiring-wished');
});
