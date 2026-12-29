import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  expectNoSidewaysScroll,
  openRole,
  signInAsNew,
  startPitchFromJobs,
  startPitchHere,
} from './helpers';
import { closeSheet, openPanel } from './pitch-panels';

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';

function seedMatchesFor(email: string): void {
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

const status = (page: Page) => page.getByTestId('pitch-status');
const emailCard = (page: Page) => page.getByTestId('doc-email');
const claims = (page: Page) => page.getByTestId('claims');
const recipients = (page: Page) => page.getByTestId('recipients');
const approval = (page: Page) => page.getByTestId('approval');
/** The case study and the resume, folded under the email. */
const fold = (page: Page, name: string) =>
  page.getByRole('heading', { name }).getByRole('button', { name });
/** Counted once each, however many sentences and documents rest on them. */
const FACTS =
  'In all three documents: 6 facts about you, each from your profile. 2 about Tidewater Pay (fictional), each with a source.';
const NEW_SENTENCE = 'I led a team of 6 across design and engineering.';

/** Change the email text in the editor and save it. */
async function editEmail(page: Page, change: (text: string) => string): Promise<void> {
  await emailCard(page).getByRole('button', { name: 'Edit email' }).click();
  const box = emailCard(page).getByLabel('Email text');
  await box.fill(change(await box.inputValue()));
  await emailCard(page).getByRole('button', { name: 'Save email' }).click();
  await expect(box).toBeHidden();
}

test('a candidate drafts a pitch from a match, checks its claims, edits, picks recipients and approves', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'pitch');
  seedMatchesFor(email);

  // There is a way in from the navigation, and nothing there yet.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Applications' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Applications' })).toBeVisible();
  await expect(page.getByText('No applications yet')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await startPitchFromJobs(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: `Pitch for ${ROLE}` })).toBeVisible();

  // The draft arrives by itself: no reload.
  await expect(status(page)).toHaveText('Needs your review', { timeout: 90_000 });
  await expect(page.getByTestId('pitch-progress')).toHaveCount(0);

  // The email as it will read, from the candidate's own address, with the greeting and sign-off.
  await expect(emailCard(page)).toContainText(email);
  await expect(emailCard(page)).toContainText('An idea for your checkout team');
  const body = page.getByTestId('email-body');
  await expect(body).toContainText('Hello,');
  await expect(body).toContainText('Asha Sample');
  // The case study and the tailored resume, built from the confirmed profile, folded under the email.
  await expect(page.getByTestId('case-study-body')).toBeHidden();
  await fold(page, 'Case study').click();
  await expect(page.getByTestId('case-study-body')).toBeVisible();
  await expect(page.getByTestId('case-study-body')).toContainText(
    'What I would do in the first 90 days',
  );
  await expectNoSidewaysScroll(page);
  // A claim about the company names the page it came
  // from, with a link and the day it was read.
  await openPanel(page, 'Proof');
  const aboutThem = claims(page)
    .getByTestId('claim')
    .filter({ hasText: 'More than 12,000 merchants use Tidewater checkout.' })
    .first();
  await expect(aboutThem).toBeVisible();
  const source = aboutThem.getByTestId('claim-source');
  await expect(source.getByRole('link')).toHaveAttribute('href', 'https://tidewater.example/');
  await expect(source.getByRole('link')).toHaveAttribute('rel', /noopener/);
  await expect(source).toContainText(/read \d{1,2} \w{3} \d{4}/);
  await closeSheet(page);
  await fold(page, 'Case study').click();
  await expect(page.getByTestId('case-study-body')).toBeHidden();
  await fold(page, 'Tailored resume').click();
  await openPanel(page, 'Proof');
  await expect(page.getByTestId('fact-count')).toBeVisible();
  // Each document's facts stand under its own name: the resume says nothing about the company.
  const inOne = (name: RegExp) => claims(page).getByRole('region', { name });
  await expect(inOne(/^In the case study$/)).toContainText('More than 12,000 merchants');
  await expect(
    inOne(/^In the .*resume$/)
      .getByTestId('claim')
      .first(),
  ).toBeVisible();
  await expect(inOne(/^In the .*resume$/)).not.toContainText('More than 12,000 merchants');
  await closeSheet(page);
  const resume = page.getByTestId('resume-body');
  await expect(resume).toBeVisible();
  await expect(resume).toContainText(
    'Senior Product Manager — Lantern Labs (fictional) · Jan 2022 to now · Bengaluru',
  );
  await expect(resume).toContainText('Payments, Pricing, Experiment design, SQL');

  await expectNoSidewaysScroll(page);
  await fold(page, 'Tailored resume').click();

  // Every claim sits beside its evidence: the quoted words and where they are from.
  await openPanel(page, 'Proof');
  await expect(page.getByTestId('fact-count')).toHaveText(FACTS);
  await expect(page.getByTestId('count-flagged')).toHaveCount(0);
  await expect(page.getByTestId('count-not-checked')).toHaveCount(0);
  const aboutMe = claims(page)
    .getByTestId('claim')
    .filter({ hasText: 'At Lantern Labs I cut checkout drop-off from 31% to 22%' });
  await expect(aboutMe.getByTestId('claim-quote')).toHaveText(
    '“Cut checkout drop-off from 31% to 22% in two quarters.”',
  );
  await expect(aboutMe.getByTestId('claim-source')).toHaveText('Your confirmed profile');
  await expect(aboutMe).toContainText('Backed by the source');
  await closeSheet(page);
  // The sentence in the email is marked and points at its evidence.
  await expect(
    body.locator('[data-state="supported"]').filter({ hasText: '31% to 22%' }),
  ).toBeVisible();
  // Pay is private: it is nowhere on this screen.
  await expect(page.getByText(/42,00,000|4200000|36,00,000/)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Edit a sentence in: it is visibly "not checked" until a re-check is asked for.
  await editEmail(page, (text) => text.replace('Could we speak', `${NEW_SENTENCE} Could we speak`));
  const added = body.locator('[data-state="not_checked"]');
  await expect(added).toContainText(NEW_SENTENCE);
  await expect(added).toContainText('not checked');
  await openPanel(page, 'Proof');
  await expect(page.getByTestId('count-not-checked')).toHaveText('1 sentence not checked');
  await expect(emailCard(page)).toContainText('Edited by you · 1 not checked');
  // What was checked before stays checked.
  await expect(page.getByTestId('fact-count')).toHaveText(FACTS);

  // Re-check: the new sentence is checked against the profile, and the page updates itself.
  await claims(page).getByRole('button', { name: 'Re-check my edits' }).click();
  await expect(page.getByTestId('count-not-checked')).toHaveCount(0, { timeout: 60_000 });
  await expect(body.locator('[data-state="not_checked"]')).toHaveCount(0);
  await expect(
    claims(page).getByTestId('claim').filter({ hasText: NEW_SENTENCE }).getByTestId('claim-quote'),
  ).toHaveText('“Led a team of 6 across design and engineering.”');
  await closeSheet(page);

  // A sentence nothing backs is flagged after a re-check, and says so in words.
  await editEmail(page, (text) =>
    text.replace('Could we speak', 'I also won a national product award. Could we speak'),
  );
  await openPanel(page, 'Proof');
  await claims(page).getByRole('button', { name: 'Re-check my edits' }).click();
  await expect(page.getByTestId('count-flagged')).toHaveText('1 not backed', { timeout: 60_000 });
  await expect(body.locator('[data-state="flagged"]')).toContainText('not backed');
  await expect(claims(page)).toContainText('No source found for this');
  // Take it out again by restoring the version before it.
  await closeSheet(page);
  await emailCard(page)
    .getByText(/Version history \(3\)/)
    .click();
  await emailCard(page).getByRole('button', { name: 'Restore version 2 of the email' }).click();
  await expect(page.getByTestId('count-flagged')).toHaveCount(0);
  await expect(emailCard(page).getByText(/Version history \(4\)/)).toBeVisible();
  await expect(body).not.toContainText('national product award');

  // The tailored resume refuses anything the profile does not hold.
  await fold(page, 'Tailored resume').click();
  const resumeCard = page.getByTestId('doc-resume');
  await resumeCard.getByRole('button', { name: 'Edit tailored resume' }).click();
  const resumeBox = resumeCard.getByLabel('Resume text');
  await resumeBox.fill((await resumeBox.inputValue()).replace('31% to 22%', '31% to 9%'));
  await resumeCard.getByRole('button', { name: 'Save tailored resume' }).click();
  await expect(resumeCard.getByRole('alert')).toContainText('not add to it');
  // Words that are not saved cannot be approved.
  await expect(approval(page)).toContainText('Save or cancel your edit first');
  await resumeCard.getByRole('button', { name: 'Cancel' }).click();
  await expect(resume).toContainText('31% to 22%');
  await fold(page, 'Tailored resume').click();

  // Recipients. Only the careers inbox is known, so the company's size changes nothing and is
  // not asked for yet.
  await expect(approval(page).getByRole('button', { name: 'Approve this pitch' })).toBeEnabled();
  // The careers inbox came from the company's own website, and says so.
  await openPanel(page, 'People');
  const inbox = recipients(page).getByTestId('recipient').filter({ hasText: 'Careers inbox' });
  await expect(inbox).toContainText('careers@tidewater.example');
  await expect(inbox.getByTestId('recipient-sources')).toContainText(
    'printed on the company’s own website',
  );
  await expect(inbox.getByTestId('recipient-slot')).toHaveText('First email · To');
  await expect(recipients(page).getByTestId('recipients-missing')).toContainText(
    'hiring manager, recruiter, founder',
  );

  // Name a hiring manager. No address is known for them, and none is made up.
  await recipients(page).getByRole('button', { name: 'Add someone' }).click();
  await recipients(page).getByLabel('Their name').fill('Priya Example');
  await recipients(page).getByRole('button', { name: 'Add this person' }).click();
  const manager = recipients(page).getByTestId('recipient').filter({ hasText: 'Priya Example' });
  await expect(manager).toContainText('No address yet');
  await expect(manager.getByTestId('recipient-slot')).toHaveText(
    'Needs an address before they can be written to',
  );
  await expect(manager.getByTestId('recipient-sources')).toContainText('Name: named by you');
  // With an address from the candidate they become the main recipient; the inbox is copied.
  await recipients(page).getByRole('button', { name: 'Add someone' }).click();
  await recipients(page).getByLabel('Their name').fill('Priya Example');
  await recipients(page)
    .getByLabel(/Their work email/)
    .fill('priya.example@tidewater.example');
  await recipients(page).getByRole('button', { name: 'Add this person' }).click();
  // Now the size decides who is first, and the bar leads to the question.
  await expect(manager).toContainText('priya.example@tidewater.example');
  await closeSheet(page);
  await expect(approval(page)).toContainText('How many people work at');
  await expect(approval(page).getByRole('button', { name: 'Approve this pitch' })).toHaveCount(0);
  await approval(page).getByRole('button', { name: 'Choose the size' }).click();
  await expect(recipients(page).getByLabel('Under about 50 people')).toBeFocused();
  await recipients(page).getByLabel('About 50 to 500 people').check();
  await expect(manager.getByTestId('recipient-slot')).toHaveText('First email · To');
  await expect(manager.getByTestId('recipient-sources')).toContainText('Address: given by you');
  await expect(inbox.getByTestId('recipient-slot')).toHaveText('First email · CC');
  await expect(page.getByTestId('mail-to')).toContainText('Priya Example');
  await expect(approval(page)).toContainText(/Nothing is sent/);
  await expectNoSidewaysScroll(page);

  // Approve exactly this.
  await closeSheet(page);
  await expect(approval(page).getByTestId('approval-blockers')).toHaveCount(0);
  await approval(page).getByRole('button', { name: 'Approve this pitch' }).click();
  await expect(status(page)).toHaveText('Approved');
  await expect(page.getByTestId('approved')).toContainText('Nothing has been sent');
  await expectNoSidewaysScroll(page);

  // It is listed as approved, and survives a reload.
  // The old address of the list still works.
  await page.goto('/pitches');
  await expect(page).toHaveURL(/\/tracker$/);
  const listed = page.getByTestId('tracker-row').filter({ hasText: ROLE });
  await expect(listed).toHaveAttribute('data-stage', 'approved');
  await expectNoSidewaysScroll(page);
  await listed.getByRole('link', { name: ROLE, exact: true }).click();
  await expect(status(page)).toHaveText('Approved');

  // Any edit after approval voids it.
  await editEmail(page, (text) => text.replace('20 minutes', '25 minutes'));
  await expect(status(page)).toHaveText('Needs your review');
  await expect(page.getByTestId('approval-voided')).toContainText('that approval no longer stands');
  await expect(page.getByTestId('approved')).toHaveCount(0);
  await expect(approval(page).getByRole('button', { name: 'Approve this pitch' })).toBeEnabled();

  // The role now leads to this pitch instead of starting another.
  await page.goto('/matches');
  await openRole(page, ROLE);
  await expect(page.getByRole('link', { name: `Open pitch for ${ROLE}` })).toBeVisible();
});

test('another person cannot open, poll or change someone else’s pitch', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'pitch-owner');
  seedMatchesFor(email);
  await page.goto('/matches');
  // From the role's own screen this time.
  await openRole(page, ROLE);
  await startPitchHere(page, ROLE);
  await expect(page).toHaveURL(/\/pitches\/\d+$/);
  const pitchPath = new URL(page.url()).pathname;
  const pitchId = pitchPath.split('/').pop() as string;
  await expect(status(page)).toHaveText('Needs your review', { timeout: 90_000 });

  const otherContext = await browser.newContext({ baseURL });
  const other = await otherContext.newPage();
  try {
    await signInAsNew(other, browser, baseURL as string, 'pitch-other');
    // A real 404, with nothing of the pitch in it.
    const response = await other.goto(pitchPath);
    expect(response?.status()).toBe(404);
    await expect(other.getByText('This pitch was not found')).toBeVisible();
    await expect(other.getByText(ROLE)).toHaveCount(0);
    await expect(other.getByText('Lantern Labs')).toHaveCount(0);
    await expectNoSidewaysScroll(other);
    const polled = await other.request.get(`/api/pitches/${pitchId}/status`);
    expect(polled.status()).toBe(404);
    // A pitch that does not exist looks exactly the same.
    expect((await other.goto('/pitches/987654'))?.status()).toBe(404);
    await other.goto('/pitches');
    await expect(other.getByText('No applications yet')).toBeVisible();
  } finally {
    await otherContext.close();
  }

  // Signed out: the page redirects to sign-in and the status says 401.
  const anonymous = await browser.newContext({ baseURL });
  try {
    const signedOut = await anonymous.request.get(pitchPath, { maxRedirects: 0 });
    expect(signedOut.status()).toBe(307);
    expect((await anonymous.request.get(`/api/pitches/${pitchId}/status`)).status()).toBe(401);
  } finally {
    await anonymous.close();
  }
  // The owner still sees it.
  await page.reload();
  await expect(status(page)).toHaveText('Needs your review');
});
