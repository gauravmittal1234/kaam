import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from './test';
import {
  expectBarAtTheEnd,
  expectNoSidewaysScroll,
  isPhone,
  openRole,
  readSignInCode,
  signInAsNew,
  startPitchFromJobs,
  closeRole,
  nextPart,
} from './helpers';
import { closeSheet, openPanel, sendPitchNow } from './pitch-panels';

const APP_DIR = path.resolve(__dirname, '..');
const SAMPLE_ROLE = 'Senior Product Manager, Checkout';
/** The candidate's private figures in the sample preferences, however they might be written. */
const PRIVATE_PAY =
  /42,00,000|36,00,000|4,200,000|3,600,000|4200000|3600000|₹42 lakh|₹36 lakh|minimum pay|current pay/i;
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1e4)}`;

const shots = process.env.E2E_SHOTS;
async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${shots}/${name}-${test.info().project.name}.png`,
    fullPage: true,
  });
}

function seedMatches(email: string): void {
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

/** Tomorrow and later, as a date-and-time field in India holds it. */
const inDays = (days: number, time: string) =>
  `${new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10)}T${time}`;

/** A hiring user at the sample company, with their work email checked, in their own browser. */
async function verifiedHiring(browser: Browser, baseURL: string): Promise<Page> {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await signInAsNew(page, browser, baseURL, 'offerer', 'hiring');
  const email = `priya.o.${unique()}@tidewater.example`;
  await page.goto('/hiring/verify');
  // The address they signed in with would do. This test checks another one with a code.
  await page.getByRole('button', { name: 'Use a different work email' }).click();
  const form = page.getByTestId('verify-form');
  await form.getByLabel('Your name').fill('Priya Example');
  await form.getByLabel('Your job title').fill('Head of Product');
  await form.getByLabel('Work email').fill(email);
  await form.getByRole('button', { name: 'Send code' }).click();
  const code = page.getByTestId('code-form');
  await expect(code).toContainText(email);
  await code.getByLabel('Code from the email').fill(await readSignInCode(browser, baseURL, email));
  await code.getByRole('button', { name: 'Check my work email' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/new$/);
  return page;
}

/** Draft, approve and send the sample pitch, and wait until the hiring team has it. */
async function sendPitch(page: Page): Promise<{ pitchId: string; applicationId: string }> {
  await startPitchFromJobs(page, SAMPLE_ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  const pitchId = new URL(page.url()).pathname.split('/').pop() as string;
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review', {
    timeout: 90_000,
  });
  await openPanel(page, 'People');
  const recipients = page.getByTestId('recipients');
  const run = unique();
  for (const [type, name, address] of [
    ['hiring_manager', 'Ravi Example', `ravi.${run}@tidewater.example`],
    ['recruiter', 'Rhea Example', `rhea.${run}@tidewater.example`],
    ['founder', 'Farah Example', `farah.${run}@tidewater.example`],
  ] as const) {
    await recipients.getByRole('button', { name: 'Add someone' }).click();
    await recipients.getByLabel('Who is this?').selectOption(type);
    await recipients.getByLabel('Their name').fill(name);
    await recipients.getByLabel(/Their work email/).fill(address);
    await recipients.getByRole('button', { name: 'Add this person' }).click();
    await expect(recipients.getByTestId('recipient').filter({ hasText: address })).toBeVisible();
  }
  await closeSheet(page);
  await sendPitchNow(page);
  await expect(page.getByTestId('sent')).toBeVisible({ timeout: 60_000 });
  await page.goto(`/tracker/${pitchId}`);
  const card = page.getByTestId('hiring-application-card');
  await expect(async () => {
    await page.reload();
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000, intervals: [1000, 2000, 3000] });
  return { pitchId, applicationId: (await card.getAttribute('data-application-id')) as string };
}

test('pay research on a role shows only what is posted, and keeps the candidate’s own figures', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'payer'));
  await page.goto('/matches');
  await openRole(page, SAMPLE_ROLE);
  await page.getByRole('button', { name: 'More about the pay' }).click();
  const card = page.getByTestId('pay-card');
  // The sample roles are made up, so they are never counted as evidence of pay.
  await expect(card.getByTestId('similar-pay')).toContainText('Not enough posted pay to compare');
  await card.getByRole('button', { name: 'Add a figure you found' }).click();
  await card.getByLabel('From', { exact: true }).fill('38');
  await expect(card).toContainText('₹38,00,000 a year');
  await card.getByLabel('Where you found it').fill('A friend <b>there</b>');
  await expectNoSidewaysScroll(page);
  await shot(page, 'pay-form');
  await card.getByRole('button', { name: 'Save figure' }).click();
  await expect(card.getByTestId('pay-notes')).toContainText('A friend <b>there</b>');
  await expect(card.getByTestId('pay-notes')).toContainText('₹38 lakh a year');
  await expectNoSidewaysScroll(page);
  await shot(page, 'pay-card');
  await card.getByRole('button', { name: /^Remove/ }).click();
  await expect(card.getByTestId('pay-notes')).not.toContainText('A friend');
});

test('an interview and an offer go from the hiring team to the candidate and back', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(420_000);
  const base = baseURL as string;
  const candidateEmail = await signInAsNew(page, browser, base, 'offered');
  seedMatches(candidateEmail);
  const hiring = await verifiedHiring(browser, base);
  const { pitchId, applicationId } = await sendPitch(page);

  // --- interviews ---
  await hiring.goto(`/hiring/applications/${applicationId}`);
  const team = hiring.getByTestId('interviews-card');
  const desk = hiring.getByTestId('desk');
  await desk.getByRole('tab', { name: /^Interview/ }).click();
  await team.getByRole('button', { name: 'Offer times' }).click();
  const plan = hiring.getByRole('dialog');
  await expect(plan).toContainText('Offer times to');
  await hiring.keyboard.press('Escape');
  await expect(plan).toBeHidden();
  await expect(team.getByRole('button', { name: 'Offer times' })).toBeFocused();
  // From "Offer times" on another page the form is open already. Closed, it leaves the keyboard
  // on the interviews, and loading the page again does not ask a second time.
  await hiring.goto('/hiring');
  await hiring.goto(`/hiring/applications/${applicationId}#offer-times`);
  await expect(plan).toBeVisible();
  await hiring.keyboard.press('Escape');
  await expect(plan).toBeHidden();
  const tab = desk.getByRole('tab', { name: /^Interview/ });
  await expect(tab).toBeFocused();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(hiring).toHaveURL(/#interviews$/);
  if (isPhone(hiring)) await expectBarAtTheEnd(hiring);
  await hiring.reload();
  await expect(team.getByRole('button', { name: 'Offer times' })).toBeVisible();
  await expect(plan).toHaveCount(0);
  await team.getByRole('button', { name: 'Offer times' }).click();
  // Pressing a time is enough. The exact times and the rest are behind Details.
  await plan.locator('summary', { hasText: 'Details' }).click();
  await plan.getByRole('button', { name: 'Add another time' }).click();
  await plan.getByLabel('Option 1, India time').fill(inDays(2, '10:30'));
  await plan.getByLabel('Option 2, India time').fill(inDays(3, '15:00'));
  await plan.getByLabel('Video link').fill('https://meet.example.test/abc');
  await plan.getByLabel('Who will be there').fill('Priya Example, Head of Product');
  await expectNoSidewaysScroll(hiring);
  await shot(hiring, 'interview-propose');
  await plan.getByRole('button', { name: 'Send times to the candidate' }).click();
  await expect(team).toContainText('Waiting for the candidate');
  await expect(hiring.getByTestId('application-stage')).toHaveText('Interview');
  await expectNoSidewaysScroll(hiring);

  await page.goto(`/tracker/${pitchId}`);
  const mine = page.getByTestId('tracker-interviews');
  await expect(mine).toContainText('Choose a time');
  await expectNoSidewaysScroll(page);
  await shot(page, 'interview-choose');
  await mine
    .getByRole('button', { name: /^Accept/ })
    .first()
    .click();
  await expect(mine.getByTestId('interview-when')).toContainText('10:30 am to 11:15 am');
  const calendar = await page.request.get(
    (await mine.getByRole('link', { name: 'Add to calendar' }).getAttribute('href')) as string,
  );
  expect(calendar.headers()['content-type']).toContain('text/calendar');
  expect(await calendar.text()).toContain(
    `DTSTART;TZID=Asia/Kolkata:${inDays(2, '10:30').replace(/[-:]/g, '')}00`,
  );
  await shot(page, 'interview-booked');

  // They ask to move it, and the team offers another time.
  await mine.getByRole('button', { name: 'Ask to move it' }).click();
  await page.getByRole('dialog').getByLabel('When could you do it?').fill('After 5 pm, please');
  await page.getByRole('dialog').getByRole('button', { name: 'Ask the hiring team' }).click();
  await expect(mine).toContainText('Waiting for new times');
  // The time they gave up can be taken out of their calendar.
  await expect(mine.getByTestId('given-up-time')).toContainText('no longer stands');
  const cancellation = await page.request.get(
    (await mine
      .getByRole('link', { name: 'Get the calendar cancellation' })
      .getAttribute('href')) as string,
  );
  expect(await cancellation.text()).toContain('METHOD:CANCEL');
  await expectNoSidewaysScroll(page);
  await shot(page, 'interview-given-up');
  await hiring.reload();
  await expect(team).toContainText('After 5 pm, please');
  await team.getByRole('button', { name: 'Offer other times' }).click();
  await plan.locator('summary', { hasText: 'Details' }).click();
  await plan.getByLabel('Day and time, in India').fill(inDays(4, '17:30'));
  await plan.getByRole('button', { name: 'Send times to the candidate' }).click();
  await expect(team).toContainText('Waiting for the candidate');
  await page.goto('/offers');
  await page
    .getByRole('button', { name: /^Accept/ })
    .first()
    .click();
  await expect(page.getByTestId('interview-when')).toContainText('5:30 pm to 6:15 pm');

  // One arranged elsewhere is added by hand.
  await page.getByRole('button', { name: 'Add an interview or an offer', exact: true }).click();
  await page.getByRole('button', { name: 'Add an interview', exact: true }).click();
  const drawer = page.getByRole('dialog');
  // It could belong to the one application there is. This one does not.
  await expect(drawer.getByLabel('Which application?')).not.toHaveValue('none');
  await drawer.getByLabel('Which application?').selectOption('None of these');
  await drawer.getByLabel('Paste the invite').fill('https://meet.example.test/orchard');
  await expect(drawer.getByLabel('Video link')).toHaveValue('https://meet.example.test/orchard');
  await drawer.getByLabel('Company').fill('Orchard Labs (fictional)');
  await drawer.getByLabel('Role', { exact: true }).fill('Group Product Manager');
  await drawer.getByLabel('Starts, India time').fill(inDays(5, '16:00'));
  await drawer.getByRole('button', { name: 'Save interview' }).click();
  await expect(page.getByTestId('month-strip')).toContainText('4:00 pm');
  // What is booked is not listed a second time: it opens from its day.
  await page
    .getByTestId('month-strip')
    .getByRole('button', { name: /Orchard Labs/ })
    .click();
  // By name: the drawer before it may still be fading out.
  const booked = page.getByRole('dialog', { name: /^Interview with Orchard Labs/ });
  await expect(booked.getByTestId('own-interview')).toContainText('Added by you');
  await page.keyboard.press('Escape');
  await expect(booked).toBeHidden();
  // A letter from a company they never wrote to is not put on the application they have.
  await page.getByRole('button', { name: 'Add an interview or an offer', exact: true }).click();
  await page.getByRole('button', { name: 'Add an offer' }).click();
  await expect(drawer.getByLabel('Which application?')).not.toHaveValue('none');
  await drawer
    .getByLabel('Paste the offer')
    .fill('Company: Orchard Labs (fictional)\nRole: Group Product Manager\nCTC: Rs 48,00,000');
  await expect(drawer.getByLabel('Which application?')).toHaveValue('none');
  await expect(drawer.getByLabel('Company')).toHaveValue('Orchard Labs (fictional)');
  await expect(drawer.getByLabel('Role', { exact: true })).toHaveValue('Group Product Manager');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  // The menu closed under the form, so on a phone its button takes the keyboard back.
  if (isPhone(page)) {
    await expect(
      page.getByRole('button', { name: 'Add an interview or an offer', exact: true }),
    ).toBeFocused();
  }
  await expectNoSidewaysScroll(page);
  await shot(page, 'offers-list');

  await hiring.goto('/hiring');
  await expect(hiring.getByTestId('upcoming-interviews')).toContainText('Asha Sample');
  expect(await hiring.content()).not.toMatch(PRIVATE_PAY);
  expect(await hiring.content()).not.toContain('Orchard Labs');
  await expectNoSidewaysScroll(hiring);
  await shot(hiring, 'hiring-home');
  await hiring.goto(`/hiring/applications/${applicationId}`);
  expect(await hiring.content()).not.toMatch(PRIVATE_PAY);
  await shot(hiring, 'hiring-application');

  // --- offers ---
  const offerCard = hiring.getByTestId('offers-card');
  await desk.getByRole('tab', { name: /^Offer/ }).click();
  await offerCard.getByRole('button', { name: 'Make an offer' }).click();
  const composer = hiring.getByRole('dialog');
  // Rupees where lakh are asked for go nowhere.
  const fixed = composer.getByLabel('Fixed pay for a year');
  await fixed.fill('48,00,000');
  await composer.getByRole('button', { name: 'Check the offer' }).click();
  await expect(composer.getByRole('alert').first()).toContainText('42 means ₹42,00,000');
  await fixed.fill('72');
  await expect(composer).toContainText('Seventy-two lakh rupees a year. About ₹6,00,000 a month.');
  await composer.getByLabel('Variable for a year').fill('6');
  await composer.getByLabel('Joining bonus').fill('2');
  await composer.locator('summary', { hasText: 'ESOP' }).click();
  await composer.getByLabel('ESOP, if any').fill('500 options, four-year vesting');
  await composer.getByLabel('Answer by').fill(inDays(10, '00:00').slice(0, 10));
  // Outside what the role posts, it is asked for on purpose.
  await composer.getByRole('button', { name: 'Check the offer' }).click();
  const meant = composer.getByLabel('Yes, I mean to offer more than we posted');
  await expect(meant).toBeVisible();
  await composer.getByRole('button', { name: 'Go back and change it' }).click();
  await fixed.fill('48');
  await composer.getByRole('button', { name: 'Check the offer' }).click();
  await expect(meant).toHaveCount(0);
  // The page they will read, before anything goes.
  await expect(composer.getByTestId('offer-total')).toHaveText('₹56 lakh');
  await expect(composer.getByTestId('offer-fixed')).toContainText('₹4,00,000 a month');
  await expect(composer).toContainText('not a signed contract');
  await expectNoSidewaysScroll(hiring);
  await shot(hiring, 'offer-form');
  // An interview is still booked: they say what becomes of it.
  await composer.getByLabel('Keep the interview').check();
  await composer.getByRole('button', { name: 'Send this offer' }).click();
  await expect(offerCard).toContainText('Waiting for the candidate');
  await expect(hiring.getByTestId('application-stage')).toHaveText('Offer');
  await expect(offerCard.getByTestId('offer-total')).toHaveText('₹56 lakh');
  expect(await hiring.content()).not.toMatch(PRIVATE_PAY);
  await expectNoSidewaysScroll(hiring);
  await shot(hiring, 'offer-made');

  await page.goto(`/tracker/${pitchId}`);
  await page
    .getByTestId('tracker-offers')
    .getByRole('link', { name: /₹48 lakh/ })
    .click();
  await expect(page).toHaveURL(/\/offers\/\d+$/);
  await expect(page.getByTestId('offer-fixed')).toContainText('Fixed');
  await expect(page.getByTestId('offer-fixed')).toContainText('₹4,00,000 a month');
  await expect(page.getByTestId('offer-variable')).toContainText('Not guaranteed');
  await expect(page.getByTestId('offer-sheet')).toContainText('not a signed contract');
  await expectNoSidewaysScroll(page);
  await shot(page, 'offer-page');

  // Help with the answer: compared, drafted, edited, and sent only on a confirmed press.
  await expect(page.getByTestId('own-goal')).toContainText('Above your minimum');
  expect(await page.content()).not.toMatch(/42,00,000|4200000|₹42 lakh/);
  const counter = page.getByTestId('counter-card');
  const ask = page.getByLabel('Fixed pay you want, a year');
  const message = counter.getByLabel('Your message');
  // The bar moves the ask, and the message beside it follows.
  await page.getByRole('slider', { name: 'Slide to your ask' }).press('ArrowRight');
  await expect(message).toHaveValue(/₹48\.5 lakh a year/);
  await ask.fill('52');
  await counter
    .getByLabel('Your reasons, in your words')
    .fill('I have led payments teams for 6 years.');
  await counter.getByText('Add a question').click();
  await counter.getByLabel(/What is the strike price/).check();
  await expect(message).toHaveValue(/₹52 lakh a year[\s\S]*strike price[\s\S]*Asha Sample$/);
  await counter.getByRole('button', { name: 'Reword it with AI' }).click();
  await expect(counter).toContainText('Put together by AI');
  await expect(message).toHaveValue(/₹52 lakh a year[\s\S]*strike price[\s\S]*Asha Sample$/);
  await expectNoSidewaysScroll(page);
  await shot(page, 'offer-counter');
  await message.fill(`${await message.inputValue()}\nP.S. <i>Thanks</i>`);
  await hiring.reload();
  await expect(hiring.getByTestId('thread-message')).toHaveCount(0);
  await counter.getByRole('button', { name: 'Send to the hiring team' }).click();
  await page.getByRole('button', { name: 'Yes, send it' }).click();
  await expect(counter.getByTestId('counter-sent')).toContainText('₹52 lakh a year');
  await hiring.reload();
  await expect(hiring.getByTestId('thread-message')).toContainText('P.S. <i>Thanks</i>');
  expect(await hiring.content()).not.toMatch(PRIVATE_PAY);

  await page.getByRole('button', { name: 'Accept offer' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Accept these terms?' })).toContainText(
    '₹48 lakh',
  );
  await page.getByRole('button', { name: 'Yes, accept' }).click();
  await expect(page.getByTestId('offer-state')).toContainText('You accepted this offer');
  await hiring.reload();
  await expect(offerCard).toContainText('Accepted');

  // Closing the application cancels the booked interview, and the candidate can clear their calendar.
  await hiring.getByText('Change stage', { exact: true }).click();
  await hiring.getByRole('button', { name: 'Not moving forward' }).click();
  // With a line of their own, read first as the candidate will read it.
  const line = 'We enjoyed reading your idea.';
  await hiring.getByRole('dialog').getByRole('button', { name: line }).click();
  await expect(hiring.getByTestId('decline-preview')).toContainText(line);
  await expectNoSidewaysScroll(hiring);
  await hiring.getByRole('dialog').getByRole('button', { name: 'Decline', exact: true }).click();
  await expect(team).toContainText('Cancelled');
  await page.goto(`/tracker/${pitchId}`);
  await expect(mine).toContainText('The hiring team cancelled this');
  await expect(page.getByTestId('hiring-timeline')).toContainText(line);
  await expect(mine.getByRole('link', { name: 'Get the calendar cancellation' })).toBeVisible();
  await expect(mine.getByRole('link', { name: 'Add to calendar' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await shot(page, 'interview-closed');
  await page.goBack();

  // Another candidate and another company get nothing.
  const offerUrl = page.url();
  const stranger = await (await browser.newContext({ baseURL: base })).newPage();
  await signInAsNew(stranger, browser, base, 'stranger');
  expect((await stranger.goto(offerUrl))?.status()).toBe(404);
  await stranger.context().close();

  await hiring.context().close();
});

test('contract work is posted, found, filtered and chosen, and its rate is never taken for a salary', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const base = baseURL as string;
  seedMatches(await signInAsNew(page, browser, base, 'contractor'));
  const hiring = await verifiedHiring(browser, base);

  await hiring.goto('/hiring/roles/new');
  const title = `Senior Product Manager, Migration ${unique()}`;
  const form = hiring.getByTestId('role-form');
  await form.getByLabel('Role title').fill(title);
  await form.getByLabel('Kind of work').selectOption('contract');
  await form.getByLabel('Length of the contract (months)').fill('3');
  await nextPart(hiring);
  await form.getByLabel('Where the work happens').selectOption('onsite');
  await form.getByLabel('Location').fill('Bengaluru');
  await nextPart(hiring);
  await form.getByLabel('Pay is for').selectOption('day');
  await form.getByLabel('Pay from').fill('9000');
  await form.getByLabel('Pay to').fill('12000');
  await nextPart(hiring);
  await form
    .getByLabel('Description')
    .fill('Move our merchants to the new ledger. SQL and pricing work each week.');
  await nextPart(hiring);
  await expectNoSidewaysScroll(hiring);
  await shot(hiring, 'contract-form');
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(hiring).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/);
  await expect(hiring.getByText('₹9,000 to ₹12,000 a day')).toBeVisible();
  await expect(hiring.getByText(/Contract for 3 months/)).toBeVisible();
  const roleId = new URL(hiring.url()).pathname.split('/').pop() as string;
  // The edit form starts from what was posted.
  await hiring.goto(`/hiring/roles/${roleId}/edit`);
  await expect(form.getByLabel('Kind of work')).toHaveValue('contract');
  await expect(form.getByLabel('Length of the contract (months)')).toHaveValue('3');
  await expect(form.getByLabel('Pay is for')).toHaveValue('day');

  // The candidate finds it with the filter, and it says what it is.
  const row = page.getByTestId('match-row').filter({ hasText: title });
  await expect(async () => {
    await page.goto('/matches?work=contract');
    await expect(row).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000, intervals: [1000, 2000, 3000] });
  await expect(row).toContainText('Contract for 3 months');
  // With room the filter that is on says so itself.
  await expect(
    isPhone(page)
      ? page.getByRole('link', { name: 'Remove Contract', exact: true })
      : page.getByRole('button', { name: /: Contract$/ }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, 'contract-filter');
  await page.goto('/matches?work=project');
  // What fits without the filters may still be offered below, under its own heading.
  await expect(page.getByRole('heading', { name: 'Nothing fits these filters' })).toBeVisible();

  // ₹12,000 a day is far under a yearly minimum as a number: it is not held against the role.
  await page.goto(`/matches/${roleId}`);
  await expect(page.getByText('₹9,000 to ₹12,000 a day').first()).toBeVisible();
  // On a phone the full list of reasons starts folded.
  const allReasons = page.getByRole('button', { name: 'See all the reasons' });
  if (await allReasons.isVisible()) await allReasons.click();
  // Inside the page only: while it streams in, a hidden copy waits after it.
  await expect(
    page.locator('#main').getByText(/Pay is a rate for this piece of work/),
  ).toBeVisible();
  await expect(page.getByText('below your minimum')).toHaveCount(0);
  await page.getByRole('button', { name: 'More about the pay' }).click();
  await expect(page.getByTestId('similar-pay')).toContainText('Not enough posted pay');
  await expectNoSidewaysScroll(page);
  await shot(page, 'contract-role');

  // Choosing full time only moves it out of the main list, and says why.
  await page.goto('/preferences');
  await page.getByRole('button', { name: /^Roles/ }).click();
  const kinds = page.getByRole('group', { name: 'Kind of work' });
  await kinds.getByRole('button', { name: 'Full time' }).click();
  await expectNoSidewaysScroll(page);
  await shot(page, 'contract-preferences');
  // On a phone the part is a sheet with its own Save.
  await page
    .getByRole('button', { name: isPhone(page) ? 'Save' : 'Save preferences', exact: true })
    .click();
  await expect(page.getByText('Preferences saved.')).toBeVisible();
  await expect(async () => {
    await page.goto('/matches?view=outside&work=contract');
    await expect(row).toContainText('Outside your preferences: Contract', { timeout: 1000 });
  }).toPass({ timeout: 60_000, intervals: [1000, 2000, 3000] });

  // Closed again: other tests count the open roles at this sample company.
  await hiring.goto(`/hiring/roles/${roleId}`);
  await closeRole(hiring);
  await page.goto('/matches?view=outside&work=contract');
  await expect(row).toHaveCount(0);
  await hiring.context().close();
});

test('a pasted offer fills in what it says for certain, and a CTC is never taken for fixed pay', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'letter');
  await page.goto('/offers');
  await page.getByRole('button', { name: 'Add an interview or an offer', exact: true }).click();
  await page.getByRole('button', { name: 'Add an offer' }).first().click();
  const drawer = page.getByRole('dialog');
  const paste = drawer.getByLabel('Paste the offer');
  await paste.fill(
    [
      'Company: Lantern Labs (fictional)',
      'Role: Senior Product Manager',
      'CTC: Rs 48,00,000',
      'Date of joining: 1 February 2030',
      'Please answer by 5 January 2030.',
    ].join('\n'),
  );
  await expect(drawer.getByLabel('Company')).toHaveValue('Lantern Labs (fictional)');
  await expect(drawer.getByLabel('Role')).toHaveValue('Senior Product Manager');
  await expect(drawer.getByLabel('Start date')).toHaveValue('2030-02-01');
  await expect(drawer.getByLabel('Answer by')).toHaveValue('2030-01-05');
  await expect(drawer.getByLabel('Fixed pay for a year')).toHaveValue('');
  await expect(drawer).toContainText('The CTC is ₹48 lakh');
  await expect(drawer).toContainText('How does it split into fixed and variable?');
  await expectNoSidewaysScroll(page);
  await shot(page, 'letter');

  // What was typed by hand stays when the text is pasted again with more in it.
  await drawer.getByLabel('Role').fill('Product Lead');
  await paste.fill('Role: Senior Product Manager\nFixed pay: 40 lakh\nVariable pay: 8 lakh');
  await expect(drawer.getByLabel('Fixed pay for a year')).toHaveValue('40');
  await expect(drawer.getByLabel('Role')).toHaveValue('Product Lead');

  // The new text names no company, so the one read before is gone and is asked for.
  await drawer.getByLabel('Company').fill('Lantern Labs (fictional)');

  // One offer is listed. With a second they stand side by side, and neither is ever lost.
  await drawer.getByRole('button', { name: 'Save offer' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByTestId('own-offer')).toContainText('Product Lead');
  await page.getByRole('button', { name: 'Add an interview or an offer', exact: true }).click();
  await page.getByRole('button', { name: 'Add an offer' }).first().click();
  await paste.fill(
    'Company: Orchard Labs (fictional)\nRole: Group Product Manager\nFixed pay: 44 lakh\nPlease answer by 9 January 2030.',
  );
  await drawer.getByRole('button', { name: 'Save offer' }).click();
  await expect(drawer).toBeHidden();
  const both = page.getByTestId('compare-offers');
  await expect(both).toBeVisible();
  await expect(both).toContainText('Lantern Labs');
  await expect(both).toContainText('Orchard Labs');
  await expectNoSidewaysScroll(page);
  await shot(page, 'two-offers');
});
