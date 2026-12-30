import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser } from './test';
import { shownName } from '../src/lib/shown-name';
import {
  closeRole,
  expectBarAtTheEnd,
  expectNoSidewaysScroll,
  isPhone,
  readSignInCode,
  signInAsNew,
  startPitchHere,
  nextPart,
} from './helpers';

/** A candidate chooses to be found, a team invites them unseen, and a yes opens the talk. */

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
const COMPANY = 'Tidewater Pay (fictional)';
/** The sample role's words, so the made-up AI answers still quote the posting. */
const POSTING = [
  'Own the checkout that small businesses use to take payments.',
  'What you will do:',
  '• Decide what the checkout team builds next and why',
  '• Run pricing and experiment design for new payment methods',
  '• Work in SQL every week to see what merchants actually do',
  'What we look for:',
  '• Five or more years in product, some of it in payments',
  '• Comfort with A/B testing and user research',
].join('\n');
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1e4)}`;

function seedCandidate(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL,
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

/** Somebody hiring at the sample company, on the form for a role. */
async function checkedTeam(browser: Browser, base: string) {
  const context = await browser.newContext({ baseURL: base });
  const team = await context.newPage();
  await signInAsNew(team, browser, base, 'finder', 'hiring');
  await team.goto('/hiring/verify');
  await team.getByRole('button', { name: 'Use a different work email' }).click();
  const verify = team.getByTestId('verify-form');
  const workEmail = `noor.${unique()}@tidewater.example`;
  await verify.getByLabel('Your name').fill('Noor Example');
  await verify.getByLabel('Your job title').fill('Head of Product');
  await verify.getByLabel('Work email').fill(workEmail);
  await verify.getByRole('button', { name: 'Send code' }).click();
  const code = team.getByTestId('code-form');
  await expect(code).toContainText(workEmail);
  await code.getByLabel('Code from the email').fill(await readSignInCode(browser, base, workEmail));
  await code.getByRole('button', { name: 'Check my work email' }).click();
  await expect(team).toHaveURL(/\/hiring\/roles\/new$/);
  return { team, context };
}

test('a candidate chooses to be found, a team invites them without a name, and a yes opens the conversation', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const base = baseURL as string;
  const email = await signInAsNew(page, browser, base, 'findable');
  seedCandidate(email);

  // The team, with its work email checked and one open role.
  const { team, context } = await checkedTeam(browser, base);

  const title = `Senior Product Manager, Payouts ${unique()}`;
  const form = team.getByTestId('role-form');
  await form.getByLabel('Role title').fill(title);
  await nextPart(team);
  await form.getByLabel('Where the work happens').selectOption('onsite');
  await form.getByLabel('Location').fill('Bengaluru');
  await nextPart(team);
  await nextPart(team);
  await form.getByLabel('Description').fill('Own how small shops get their money the same day.');
  await form.getByLabel('Skills').fill('Payments, SQL, Pricing');
  await nextPart(team);
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(team).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 30_000 });
  const roleId = new URL(team.url()).pathname.split('/').pop() as string;

  // Off by default: nobody is there to find.
  await team.goto(`/hiring/people?role=${roleId}`);
  await expect(team.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(team.getByTestId('person-row')).toHaveCount(0);

  // One switch, beside exactly what is shown. None of it says who they are.
  await page.goto('/be-found');
  const toggle = page.getByTestId('finding-switch');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId('finding-preview')).not.toContainText(/Asha|Lantern/);
  await toggle.click();
  await expect(page.getByText('Hiring teams can find you now.')).toBeVisible();
  await expect(toggle).toBeChecked();
  await expectNoSidewaysScroll(page);

  // The team finds one person, with reasons and no name, and writes a note.
  await team.reload();
  await expect(team.getByTestId('person-row')).toHaveCount(1);
  await expect(team.locator('main')).not.toContainText(/Asha|Lantern|@example\.test/);
  await expectNoSidewaysScroll(team);
  await team.getByTestId('person-row').getByRole('link').first().click();
  const pane = team.getByTestId('person-pane');
  await expect(pane).toBeVisible();
  await expect(pane).not.toContainText(/Asha|Lantern|@example\.test/);
  expect(team.url()).not.toMatch(/asha|example\.test/i);
  await team.getByTestId('invite-open').click();
  const note =
    'You would decide how a shop gets its money the same hour. We ask for your payments work.';
  await team.getByLabel('Your note').fill(note);
  await team.getByTestId('invite-send').click();
  await expect(team).toHaveURL(/\/hiring\/people\/invitations\?open=\d+$/);
  await expect(team.getByTestId('sent-invitation')).toContainText('Name not shared');
  await expectNoSidewaysScroll(team);
  const invitation = new URL(team.url()).searchParams.get('open') as string;

  // It is on Home and in Messages. Until they answer, neither side can write.
  await page.goto('/home');
  await page
    .getByRole('link', { name: /Read and answer/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/messages/invitations/${invitation}$`));
  const own = page.getByTestId('own-invitation');
  await expect(own).toContainText(note);
  await expect(own).toContainText(title);
  await expect(page.getByTestId('invitation-reply')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.getByTestId('invitation-yes').click();
  const reply = page.getByTestId('invitation-reply');
  await expect(reply).toBeVisible();
  await reply.getByRole('textbox').fill('Happy to talk. Thursday at 11 works.');
  await reply.getByRole('button', { name: /Send/ }).click();
  // Emptied once it is sent: until then the box itself holds the words.
  await expect(reply.getByRole('textbox')).toHaveValue('');
  await expect(own).toContainText('Thursday at 11 works.');

  // Only now does the team read a name, and the conversation is open to both.
  await team.goto(`/hiring/people/invitations?open=${invitation}`);
  const sent = team.getByTestId('sent-invitation');
  await expect(sent).toContainText('Asha');
  await expect(sent).toContainText('Thursday at 11 works.');
  await expect(sent).not.toContainText('@example.test');
  await sent.getByTestId('invitation-reply').getByRole('textbox').fill('Thursday it is.');
  await sent.getByTestId('invitation-reply').getByRole('button', { name: /Send/ }).click();
  await expect(sent.getByTestId('invitation-reply').getByRole('textbox')).toHaveValue('');
  await expect(sent).toContainText('Thursday it is.');
  await page.goto('/messages');
  await expect(
    page.getByTestId('own-invitation-row').filter({ hasText: shownName(COMPANY) }),
  ).toBeVisible();

  // Off is off at once.
  await page.goto('/be-found');
  await page.getByTestId('finding-switch').click();
  await expect(page.getByText('Off. No hiring team can find you.')).toBeVisible();
  await team.goto(`/hiring/people?role=${roleId}`);
  await expect(team.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(team.getByTestId('person-row')).toHaveCount(0);

  // The longest name a role is likely to have fits its button on the narrowest phones.
  const long = 'Senior Reliability Engineer, Cross Border Payout Settlements';
  expect(long).toHaveLength(60);
  await team.goto('/hiring/roles/new');
  await form.getByLabel('Role title').fill(long);
  await nextPart(team);
  await form.getByLabel('Location').fill('Pune');
  await nextPart(team);
  await nextPart(team);
  await form.getByLabel('Description').fill('Keep the money of small shops moving every hour.');
  await nextPart(team);
  if (isPhone(team)) await expectBarAtTheEnd(team);
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(team).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 30_000 });
  const longId = new URL(team.url()).pathname.split('/').pop() as string;
  const size = team.viewportSize();
  for (const width of [320, 360]) {
    await team.setViewportSize({ width, height: 740 });
    await team.goto(`/hiring/people?role=${roleId}`);
    const nobody = team.getByTestId('people-start');
    await expect(nobody.getByRole('link', { name: `Look for ${long}` })).toBeVisible();
    // The card cuts what is too wide, so the page itself never scrolls sideways.
    const cut = await nobody.evaluate((card) => {
      const edge = card.getBoundingClientRect().right;
      return [...card.querySelectorAll('h2, p, a, li')]
        .filter((each) => {
          const box = each.getBoundingClientRect();
          return box.right > edge || each.scrollWidth > each.clientWidth + 1;
        })
        .map((each) => each.textContent);
    });
    expect(cut, `at ${width}`).toEqual([]);
    await expectNoSidewaysScroll(team);
  }
  if (size) await team.setViewportSize(size);
  for (const id of [longId, roleId]) {
    await team.goto(`/hiring/roles/${id}`);
    await closeRole(team);
  }
  await context.close();
});

test('a role asks a question, the candidate answers it from their profile, and the team reads it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const base = baseURL as string;
  const email = await signInAsNew(page, browser, base, 'answering');
  seedCandidate(email);
  const { team, context } = await checkedTeam(browser, base);

  const title = `Senior Product Manager, Refunds ${unique()}`;
  const form = team.getByTestId('role-form');
  await form.getByLabel('Role title').fill(title);
  await nextPart(team);
  await form.getByLabel('Where the work happens').selectOption('onsite');
  await form.getByLabel('Location').fill('Bengaluru');
  await nextPart(team);
  await nextPart(team);
  await form.getByLabel('Description').fill(POSTING);
  await form.getByLabel('Skills').fill('Payments, SQL');
  await nextPart(team);
  // What may not be asked is refused, with the reason.
  if (isPhone(team)) await form.getByRole('button', { name: 'Add questions' }).click();
  await form.getByRole('button', { name: 'Write your own' }).click();
  const question = form.getByTestId('role-question').first();
  await question.getByRole('textbox').first().fill('Are you married?');
  await expect(question).toContainText('You cannot ask about marriage or family');
  await question.getByRole('textbox').first().fill('Have you worked in SQL?');
  await question.getByRole('combobox').selectOption('yes_no');
  await form.getByRole('button', { name: /Pick from good ones/ }).click();
  await form
    .getByRole('button', { name: /How many years have you done this kind of work/ })
    .click();
  await expect(form.getByTestId('role-question')).toHaveCount(2);
  await expectNoSidewaysScroll(team);
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(team).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 30_000 });
  const roleId = new URL(team.url()).pathname.split('/').pop() as string;

  await page.goto(`/matches/${roleId}`);
  await startPitchHere(page, title);
  await page.waitForURL(/\/pitches\/\d+/, { timeout: 60_000 });
  const open = page.getByTestId('apply-open');
  await expect(open).toBeEnabled({ timeout: 60_000 });
  if (isPhone(page)) await expectBarAtTheEnd(page);
  await open.click();
  const sheet = page.getByRole('dialog', { name: /^Apply to / });
  const asks = sheet.getByTestId('answer-fields');
  // Nothing is filled in for them, and a missing answer is asked for where it is.
  await expect(asks.getByRole('radio', { checked: true })).toHaveCount(0);
  await sheet.getByTestId('apply-through-rolish').click();
  await expect(asks).toContainText('This one needs an answer.');
  await asks.getByRole('radio', { name: 'Yes' }).check();
  await asks.getByTestId('use-suggestion').last().click();
  await expectNoSidewaysScroll(page);
  await sheet.getByTestId('apply-through-rolish').click();
  await expect(page.getByTestId('applied-notice')).toBeVisible();

  await team.goto(`/hiring/applicants?role=${roleId}`);
  // On a phone the list comes first, and the application opens over it.
  await team.getByTestId('applicant-row').getByRole('link').first().click();
  await team
    .locator('main a[href^="/hiring/applications/"]')
    .filter({ visible: true })
    .first()
    .click();
  const read = team.getByTestId('application-answers');
  await expect(read).toContainText('Have you worked in SQL?');
  await expect(read).toContainText('Yes');
  await expectNoSidewaysScroll(team);
  await team.goto(`/hiring/roles/${roleId}`);
  await closeRole(team);
  await context.close();
});
