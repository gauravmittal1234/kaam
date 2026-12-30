import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from './test';
import { codeIn, expectNoSidewaysScroll, isPhone, signInAsNew } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

/** Everything here is a stand-in: the payment service, the mailbox, and the clock on a session. */
function script(...args: string[]): void {
  execFileSync('npx', ['tsx', ...args], {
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

/** A first name of letters only, new for each run. */
const freshName = () =>
  `Ira${Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')}`;

async function newestMail(browser: Browser, baseURL: string, to: string): Promise<string> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    await page.goto('/dev/mailbox');
    const body = page
      .locator(`[data-testid="dev-mail"][data-to="${to}"] [data-testid="dev-mail-body"]`)
      .first();
    await expect(body).toBeVisible();
    return await body.innerText();
  } finally {
    await context.close();
  }
}

async function becomeInsider(page: Page, browser: Browser, baseURL: string, name: string) {
  await page.goto('/insiders/offer');
  // The part of Network they are in is on screen, on a phone too.
  await expect(
    page.getByRole('navigation', { name: 'Network' }).getByRole('link', { name: /^Insiders/ }),
  ).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await page.getByLabel('First name').fill(name);
  await page.getByLabel('Your role').fill('Engineering Manager');
  await next.click();
  await page.getByLabel('The team and how it works').check();
  await page.getByLabel('English').check();
  await next.click();
  await expect(page.getByRole('group', { name: 'Lengths and prices' })).toBeVisible();
  await expect(page.getByText('You get ₹1,050')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Price for 45 minutes' }).getByLabel('₹2,000').check();
  await expect(page.getByText('You get ₹1,400')).toBeVisible();
  await next.click();
  for (const statement of [
    'My employer’s rules allow',
    'I do not work for a government',
    'I will not share confidential',
    'I will not sell, promise',
  ]) {
    await page.getByLabel(statement).check();
  }
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByText('Hidden: work email not confirmed')).toBeVisible();

  const workEmail = `${name.toLowerCase()}@tidewater.example`;
  await page.getByLabel('Work email').fill(workEmail);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible();
  const mail = await newestMail(browser, baseURL, workEmail);
  // The employer's mail system can read this message.
  expect(mail).not.toMatch(/insider|session|paid/i);
  await page.getByLabel('Code', { exact: true }).fill(codeIn(mail));
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText('Hidden: no hours')).toBeVisible();
  // It can be renewed, or moved to a new employer, at any time.
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByLabel('Work email')).toBeVisible();

  // Free all day, every day, so the test does not depend on the day it runs.
  for (let day = 1; day <= 7; day += 1) {
    await page.getByRole('button', { name: 'Add weekly hours' }).click();
    const row = page.getByRole('group', { name: `Hours ${day}`, exact: true });
    await row.getByLabel('Day').selectOption(String(day));
    await row.getByLabel('From').selectOption('0');
    await row.getByLabel('To').selectOption('1440');
  }
  await page.getByRole('button', { name: 'Save hours' }).click();
  await expect(page.getByText('Hours saved')).toBeVisible();
  await expect(page.getByText('Shown to candidates', { exact: true })).toBeVisible();
}

/** The way on from the calendar: shorter on a phone, where it is the same press. */
const goOn = (page: Page) =>
  page.getByRole('button', {
    name: isPhone(page) ? 'Continue' : 'Continue to payment',
    exact: true,
  });

/** On a phone the times are a sheet, behind the button at the foot. */
async function openTimes(page: Page): Promise<void> {
  if (isPhone(page)) await page.getByRole('button', { name: 'Pick a time', exact: true }).click();
}

/** The third free day on the calendar. */
async function pickDay(page: Page): Promise<void> {
  await page.getByRole('group', { name: 'Day', exact: true }).getByRole('radio').nth(2).check();
}

/** A paid session with the sample insider Leela, on the session page. Gives back its id. */
async function bookLeela(page: Page): Promise<string> {
  await page.goto('/insiders');
  await page.getByRole('link', { name: /See times for Leela/ }).click();
  await openTimes(page);
  await page.getByRole('radio', { name: /^45 minutes/ }).check();
  await pickDay(page);
  await page.getByRole('group', { name: /^Time/ }).getByRole('radio').first().check();
  await goOn(page).click();
  await page.getByLabel('I am buying a conversation').check();
  await page.getByRole('button', { name: 'Pay ₹1,500 (test) and book' }).click();
  await expect(page.getByText('Booked', { exact: true })).toBeVisible();
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

test.describe('Insider sessions', () => {
  test('one person offers sessions, another books, moves, joins and gives feedback, and the payout is credited', async ({
    page,
    browser,
    baseURL,
    viewport,
  }) => {
    test.setTimeout(240_000);
    script('scripts/e2e-insiders.ts', 'people');
    const name = freshName();
    await signInAsNew(page, browser, baseURL!, 'insider');
    await becomeInsider(page, browser, baseURL!, name);
    await expect(page.getByTestId('payments-not-live').first()).toBeVisible();
    await expect(page.getByTestId('payout-balance')).toHaveText('₹0');
    await expectNoSidewaysScroll(page);

    // The candidate, in a browser of their own.
    const context = await browser.newContext({ baseURL, viewport });
    const candidate = await context.newPage();
    const candidateEmail = await signInAsNew(candidate, browser, baseURL!, 'books');
    script('scripts/e2e-seed-matches.ts', candidateEmail);

    await candidate.goto('/network');
    await candidate
      .getByRole('navigation', { name: 'Network' })
      .getByRole('link', { name: /^Insiders/ })
      .click();
    await expect(candidate.getByRole('heading', { level: 1, name: 'Insiders' })).toBeVisible();
    // A phone says it on the page of the person, before anything is bought.
    if (!isPhone(candidate)) {
      await expect(candidate.getByText('Referrals are never sold')).toBeVisible();
    }
    await expect(candidate.getByTestId('payments-not-live')).toContainText(
      'Booking is not open yet',
    );
    // On a phone these are in a sheet behind one button. The topics stay in the open.
    if (isPhone(candidate)) await candidate.getByRole('button', { name: /^Filters/ }).click();
    await candidate
      .getByLabel('Company', { exact: true })
      .filter({ visible: true })
      .selectOption({ label: 'Tidewater Pay (fictional)' });
    await candidate
      .getByLabel('Only companies I have a match or pitch with')
      .filter({ visible: true })
      .check();
    // Each choice shows at once: there is nothing else to press.
    await expect(candidate).toHaveURL(/companyId=\d+&mine=1/);
    if (isPhone(candidate)) await candidate.getByRole('button', { name: /^Show \d+ pe/ }).click();
    await candidate.getByRole('button', { name: 'The team', exact: true }).click();
    await expect(candidate).toHaveURL(/topic=team/);
    const row = candidate
      .getByRole('region', {
        name: isPhone(candidate) ? 'At your companies' : 'Where you have a match or pitch',
      })
      .getByTestId('insider-row')
      .filter({ hasText: name });
    await expect(row).toHaveCount(1);
    await expectNoSidewaysScroll(candidate);

    await row.getByRole('link', { name: `See times for ${name}` }).click();
    await expect(candidate.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(candidate.getByText('It is not a referral, an interview or a job.')).toBeVisible();
    const note = candidate.getByLabel('What do you want to talk about?');
    const starter = candidate.getByRole('button', { name: 'What does a normal week look like?' });
    const time = candidate.getByRole('radio', { name: '11:00 am', exact: true });
    if (isPhone(candidate)) {
      // The price and the one button are on the first screen. A question picked there is in the
      // note of the sheet it opens.
      const book = candidate.getByRole('button', { name: 'Pick a time', exact: true });
      await expect(book).toBeInViewport({ ratio: 1 });
      await expect(candidate.getByText(/^30 minutes, ₹600/)).toBeInViewport({ ratio: 1 });
      await expect(time).toHaveCount(0);
      await starter.click();
      await expect(starter).toHaveAttribute('aria-pressed', 'true');
      await book.click();
      const sheet = candidate.getByRole('dialog', { name: 'Pick a time' });
      await expect(sheet.getByTestId('payments-not-live')).toContainText('This is a test.');
      await expect(sheet).toContainText('It is not a referral, an interview or a job.');
      await expect(sheet.getByText('full refund').first()).toBeVisible();
      await pickDay(candidate);
      await time.check();
      await expect(note).toHaveValue('What does a normal week look like?');
      await note.fill('How does the team plan its work?\nWhat does a normal week look like?');
    } else {
      await expect(candidate.getByText('full refund').first()).toBeVisible();
      await pickDay(candidate);
      await time.check();
      await note.fill('How does the team plan its work?');
      // A question picked on the other side of the page goes on a line of its own.
      await starter.click();
      await expect(starter).toHaveAttribute('aria-pressed', 'true');
      await expect(note).toHaveValue(
        'How does the team plan its work?\nWhat does a normal week look like?',
      );
    }
    await expectNoSidewaysScroll(candidate);
    await goOn(candidate).click();

    await expect(candidate).toHaveURL(/\/insiders\/sessions\/\d+$/);
    const sessionPath = new URL(candidate.url()).pathname;
    const sessionId = sessionPath.split('/').at(-1)!;
    const pay = candidate.getByRole('button', { name: 'Pay ₹600 (test) and book' });
    await expect(pay).toBeDisabled();
    await expect(candidate.getByTestId('payments-not-live')).toBeVisible();
    await candidate.getByLabel('I am buying a conversation').check();
    await pay.click();
    await expect(candidate.getByText('Booked', { exact: true })).toBeVisible();
    // Said while there was something to pay, and not under a session that is booked.
    await expect(candidate.getByTestId('payments-not-live')).toHaveCount(0);
    await expect(candidate.getByText('has not added a meeting link yet')).toBeVisible();

    // Moving it keeps the session and the payment.
    const before = await candidate.getByTestId('session-when').innerText();
    await candidate.getByRole('button', { name: 'Move to another time' }).click();
    // Not the first day: after 4 pm, tomorrow's 4 pm is less than a day away and is not offered.
    await pickDay(candidate);
    await candidate.getByRole('radio', { name: '4:00 pm', exact: true }).check();
    await candidate.getByRole('button', { name: 'Move the session' }).click();
    await expect(candidate.getByTestId('session-when')).not.toHaveText(before);
    await expect(candidate.getByTestId('session-when')).toContainText('4:00 pm');
    await expectNoSidewaysScroll(candidate);

    // The insider sees the note, and a bad link is refused.
    await page.goto('/insiders/sessions');
    await page.getByRole('list', { name: 'Coming up' }).getByRole('link').first().click();
    await expect(page).toHaveURL(new RegExp(`${sessionPath}$`));
    await expect(page.getByText('How does the team plan its work?')).toBeVisible();
    await page.getByLabel('Meeting link').fill('http://meet.example/abc');
    await page.getByRole('button', { name: 'Save link' }).click();
    await expect(page.getByText(/https/).first()).toBeVisible();
    await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
    await page.getByLabel('Meeting link').fill('https://meet.example/abc');
    await page.getByRole('button', { name: 'Save link' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);

    // Too early for the candidate to see it, then near the time.
    await candidate.reload();
    await expect(candidate.getByText('The meeting link is ready.')).toBeVisible();
    await expect(candidate.getByRole('link', { name: 'Join the meeting' })).toHaveCount(0);
    script('scripts/e2e-insiders.ts', 'start', sessionId, '30');
    await candidate.reload();
    await expect(candidate.getByRole('link', { name: 'Join the meeting' })).toHaveAttribute(
      'href',
      'https://meet.example/abc',
    );

    // A stranger gets the same answer as for a session that does not exist.
    const third = await browser.newContext({ baseURL, viewport });
    const stranger = await third.newPage();
    await signInAsNew(stranger, browser, baseURL!, 'stranger');
    await stranger.goto(sessionPath);
    await expect(stranger.getByText('This is not here')).toBeVisible();
    await third.close();

    // It took place. Feedback settles it.
    script('scripts/e2e-insiders.ts', 'start', sessionId, '-60');
    await candidate.reload();
    await candidate.getByRole('radio', { name: 'Very good' }).check();
    await candidate.getByLabel('No, it did not come up in return for money').check();
    await expectNoSidewaysScroll(candidate);
    await candidate.getByRole('button', { name: 'Send feedback' }).click();
    await expect(candidate.getByText('Your feedback was sent to Rolish.')).toBeVisible();
    await expect(candidate.getByText('Done', { exact: true })).toBeVisible();

    // What they write for themselves stays with them.
    await candidate.getByLabel('Your notes').fill('Ask Asha about the platform team.');
    await candidate.getByRole('button', { name: 'Save notes' }).click();
    await expect(candidate.getByText('Saved. Only you can read these.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Your notes')).toHaveValue('');

    // The insider says where the money goes, and it is sent.
    await page.goto('/insiders/offer');
    await expect(page.getByTestId('payout-balance')).toHaveText('₹420');
    await page.getByRole('link', { name: 'Earnings and payouts' }).click();
    await expect(page.getByTestId('statement')).toContainText('₹600 paid, ₹180 to Rolish');
    await page.getByRole('button', { name: 'Add where to send it' }).click();
    await page.getByRole('radio', { name: 'Bank account' }).check();
    await page.getByLabel('Name on the account').fill(name);
    await page.getByLabel('Account number', { exact: true }).fill('123456789012');
    await page.getByLabel('Account number again').fill('123456789013');
    await page.getByLabel('IFSC').fill('ABCD0123456');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('The two account numbers are not the same.')).toBeVisible();
    await page.getByLabel('Account number again').fill('123456789012');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId('payout-to')).toHaveText('••••9012');
    await expect(page.locator('body')).not.toContainText('123456789012');
    await expectNoSidewaysScroll(page);
    script('scripts/e2e-insiders.ts', 'pay-out');
    await page.reload();
    await expect(page.getByTestId('payout-balance')).toHaveText('₹0');
    await expect(page.getByTestId('statement')).toContainText('Sent to you');
    await expectNoSidewaysScroll(page);

    // Reporting a problem afterwards is still possible.
    await candidate.getByRole('button', { name: 'Report a problem' }).click();
    await candidate.getByLabel('What is wrong?').selectOption('other');
    await candidate.getByRole('button', { name: 'Send report' }).click();
    await expect(candidate.getByText('Your report was sent.')).toBeVisible();
    await context.close();
  });

  test('a booked session can be cancelled, with the refund said before and after', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    script('scripts/e2e-insiders.ts', 'people');
    await signInAsNew(page, browser, baseURL!, 'cancels');
    await page.goto('/insiders');
    await page.getByRole('link', { name: /See times for Leela/ }).click();
    await openTimes(page);
    await page.getByRole('radio', { name: /^45 minutes/ }).check();
    await pickDay(page);
    await page.getByRole('group', { name: /^Time/ }).getByRole('radio').first().check();
    await goOn(page).click();
    await page.getByLabel('I am buying a conversation').check();
    await page.getByRole('button', { name: 'Pay ₹1,500 (test) and book' }).click();
    await page.getByRole('button', { name: 'Cancel session' }).click();
    await expect(page.getByText('You get ₹1,500 of ₹1,500 back.')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByTestId('session-outcome')).toHaveText(
      'You cancelled this session. ₹1,500 goes back to you.',
    );
    await expectNoSidewaysScroll(page);
    await page.goto('/insiders/sessions');
    await expect(page.getByText('Nothing coming up')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Past sessions' })).toContainText('Leela');
    await expectNoSidewaysScroll(page);
  });

  test('when the insider asked to move and nothing was picked, the full refund stays open', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    script('scripts/e2e-insiders.ts', 'people');
    await signInAsNew(page, browser, baseURL!, 'unmoved');
    const id = await bookLeela(page);
    script('scripts/e2e-insiders.ts', 'asks-to-move', id);
    script('scripts/e2e-insiders.ts', 'start', id, '-90');
    await page.reload();
    await expect(page.getByTestId('session-waiting')).toContainText(
      'You can still cancel for a full refund.',
    );
    await expect(page.getByRole('heading', { name: 'How did it go?' })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Cancel session' }).click();
    await expect(page.getByText('You get ₹1,500 of ₹1,500 back.')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByTestId('session-outcome')).toHaveText(
      'You cancelled this session. ₹1,500 goes back to you.',
    );
  });

  test('a refund that got smaller since the page was opened is said, and nothing is cancelled', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    script('scripts/e2e-insiders.ts', 'people');
    await signInAsNew(page, browser, baseURL!, 'late');
    const id = await bookLeela(page);
    await page.getByRole('button', { name: 'Cancel session' }).click();
    await expect(page.getByText('You get ₹1,500 of ₹1,500 back.')).toBeVisible();
    script('scripts/e2e-insiders.ts', 'start', id, '600');
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByText('Nothing was cancelled.')).toContainText('₹750 of ₹1,500');
    await expect(page.getByText('You get ₹750 of ₹1,500 back.', { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByTestId('session-outcome')).toHaveText(
      'You cancelled this session. ₹750 goes back to you.',
    );
  });

  test('"I was there" is kept, and a person decides', async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    script('scripts/e2e-insiders.ts', 'people');
    await signInAsNew(page, browser, baseURL!, 'present');
    const id = await bookLeela(page);
    script('scripts/e2e-insiders.ts', 'start', id, '-90');
    script('scripts/e2e-insiders.ts', 'says-absent', id);
    await page.reload();
    await expect(page.getByText('Leela says you did not come.')).toBeVisible();
    await page.getByRole('button', { name: 'That is not right, I was there' }).click();
    await page.getByRole('button', { name: 'Yes, I was there' }).click();
    await expect(page.getByText('You said that you were there.')).toBeVisible();
    await expect(page.getByText('Nothing is settled until they are done.')).toBeVisible();
    await expect(page.getByRole('button', { name: /I was there/ })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    script('scripts/e2e-insiders.ts', 'took-place', id);
    await page.reload();
    await expect(page.getByTestId('session-outcome')).toHaveText('This session took place.');
  });

  test('a time picked on the list is picked on the page, and one that has gone is said', async ({
    page,
    browser,
    baseURL,
  }) => {
    script('scripts/e2e-insiders.ts', 'people');
    await signInAsNew(page, browser, baseURL!, 'picks');
    await page.goto('/insiders');
    if (isPhone(page)) {
      // The row of a phone leads to the page, where the time is picked.
      await page.getByRole('link', { name: /See times for Leela/ }).click();
      await openTimes(page);
      await pickDay(page);
      await page.getByRole('group', { name: /^Time/ }).getByRole('radio').first().check();
    } else {
      const time = page
        .getByRole('list', { name: /Free times with Leela/ })
        .getByRole('link')
        .nth(1);
      const clock = await time.locator('b').innerText();
      await time.click();
      await expect(page.getByRole('radio', { name: clock, exact: true })).toBeChecked();
    }
    await expect(goOn(page)).toBeEnabled();
    await expectNoSidewaysScroll(page);

    const url = new URL(page.url());
    url.searchParams.set('at', '2020-01-01T10:00:00.000Z');
    await page.goto(url.toString());
    await expect(page.getByText('That time has gone. Pick another one.')).toBeVisible();
    await expect(goOn(page)).toBeDisabled();
  });

  test('a hiring account has no way in', async ({ page, browser, baseURL }) => {
    await signInAsNew(page, browser, baseURL!, 'hirer', 'hiring');
    await page.goto('/insiders');
    await expect(page).not.toHaveURL(/\/insiders/);
  });
});
