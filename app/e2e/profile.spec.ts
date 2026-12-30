import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from './test';
import { writeZip } from '../src/lib/zip';
import { expectNoSidewaysScroll, isPhone, seedMatches, signInAsNew } from './helpers';
import { closeSheet } from './pitch-panels';

const RESUME_TEXT = readFileSync(path.join(__dirname, 'fixtures/resume.txt'), 'utf8');

/** Paste the fictional resume and wait, without reloading, until it has been read. */
async function pasteResumeAndWait(page: Page, text = RESUME_TEXT): Promise<void> {
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { level: 1, name: 'Add your resume' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByText('Paste the text instead').click();
  await page.getByLabel('Resume text').fill(text);
  await page.getByRole('button', { name: 'Read this text' }).click();
  // The page moves on by itself when the background job finishes.
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 30_000,
  });
}

test('a candidate pastes a resume, checks what was read, confirms, and sets preferences', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'asha');

  // Home points a new candidate at onboarding.
  await page.getByRole('link', { name: 'Add your resume' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  // Too little text is refused before anything is sent.
  await page.getByText('Paste the text instead').click();
  await page.getByLabel('Resume text').fill('Just a line.');
  await page.getByRole('button', { name: 'Read this text' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'too short' })).toBeVisible();
  // It was about those words: with the full text in the box nothing is wrong any more.
  await page.getByLabel('Resume text').fill(RESUME_TEXT);
  await expect(page.getByRole('alert').filter({ hasText: 'too short' })).toHaveCount(0);
  await expect(page.getByLabel('Resume text')).not.toHaveAttribute('aria-invalid', 'true');

  await pasteResumeAndWait(page);
  expect(new URL(page.url()).search).toBe('');

  // Every line was found in the resume, so nothing is asked; what was read is a calm summary.
  await expect(page.getByTestId('profile-check')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Asha Sample' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveCount(0);
  const job = page.getByRole('group', { name: 'Job 1' });
  await expect(job.getByRole('heading', { name: 'Senior Product Manager' })).toBeVisible();
  await expect(job.getByText('Lantern Labs (fictional)', { exact: true })).toBeVisible();
  const line = job.getByText('Led a team of 6 across design and engineering.', { exact: true });
  // What they did there is what has to be checked: nothing of it is folded away.
  await expect(line).toBeVisible();
  // On a phone the resume itself is one press away, and the way back too.
  if ((page.viewportSize()?.width ?? 0) <= 960) {
    const resume = page.getByRole('region', { name: 'Your resume' });
    await expect(resume).toBeHidden();
    await page.getByRole('button', { name: 'Your resume', exact: true }).click();
    await expect(resume).toContainText('Lantern Labs (fictional)');
    await expect(line).toBeHidden();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'What we read' }).click();
    await expect(line).toBeVisible();
  }
  // Edit turns what a job or a school says into fields.
  const done = page.getByRole('button', { name: 'Done', exact: true });
  await page.getByRole('button', { name: 'Edit job 1' }).click();
  await expect(page.getByLabel('Company')).toHaveValue('Lantern Labs (fictional)');
  await done.click();
  await page.getByRole('button', { name: 'Edit education 1' }).click();
  await expect(page.getByLabel('School or college')).toHaveValue('Example Institute of Technology');
  await done.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Nothing is in the profile until it is confirmed.
  const other = await page.context().newPage();
  await other.goto('/profile');
  await expect(other.getByRole('heading', { name: "Your profile isn't set up yet" })).toBeVisible();
  await other.close();

  // Correct a line, drop a skill, add one, then confirm.
  await page.getByRole('button', { name: 'Edit about you' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Asha Sample');
  await page.getByLabel('Headline').fill('Senior Product Manager, payments');
  await page.getByRole('button', { name: 'Edit skills' }).click();
  await page.getByRole('button', { name: 'Remove skill Pricing' }).click();
  // Typed and not added: confirming takes it along.
  await page.getByLabel('Add a skill').fill('Roadmapping');
  await page.getByRole('button', { name: 'Confirm profile' }).click();

  // First run continues to preferences.
  await expect(page).toHaveURL(/\/preferences$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Which roles do you want?' }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // What the profile says now is already there, and can be taken away.
  // The title of the job, not the headline, which nobody searches for.
  await expect(page.getByRole('button', { name: /^Remove role / })).toHaveAccessibleName(
    'Remove role Senior Product Manager',
  );
  // One question at a time. What stands in the box is an answer, with no Enter and no Add.
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await page.getByRole('button', { name: /^Remove role / }).click();
  await next.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Add at least one role' })).toBeVisible();
  await page.getByLabel('Roles you want').fill('Product Manager');
  await next.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Where do you want to work?' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Remove location / })).toHaveCount(1);
  await page.getByLabel('Cities').fill('Pune');
  await next.click();
  // The least pay can wait, and is asked for with a plain reason.
  await expect(page.getByText('Hiring teams never see these numbers.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  // Not needed to go on: one button, whether it is filled in or not.
  await expect(page.getByRole('button', { name: /skip/i })).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('heading', { level: 1, name: /Anything else/ })).toBeVisible();
  // Left empty is an answer. A phone shows one question and nothing beside it.
  if (!isPhone(page)) {
    await expect(page.getByRole('region', { name: 'Your answers so far' })).toContainText(
      'Any pay',
    );
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel(/Minimum fixed pay/)).toHaveValue('');
  await page.getByLabel(/Minimum fixed pay/).fill('a lot');
  await next.click();
  await expect(page.getByLabel(/Minimum fixed pay/)).toBeFocused();
  await expect(page.getByLabel(/Minimum fixed pay/)).toHaveAttribute('aria-invalid', 'true');
  // Rupees where lakh are asked for: said as what it is.
  await page.getByLabel(/Minimum fixed pay/).fill('9999999');
  await next.click();
  await expect(page.getByText(/Enter pay in lakh: 42 means/)).toBeVisible();
  await page.getByLabel(/Minimum fixed pay/).fill('32');
  // What was answered is still there on the way back.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove location Pune' })).toBeVisible();
  await next.click();
  await expect(page.getByLabel(/Minimum fixed pay/)).toHaveValue('32');
  await next.click();

  await page.getByText('Narrow by company').click();
  await page.getByRole('button', { name: 'Series A', exact: true }).click();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'See my jobs' }).click();

  // And then to the jobs that fit.
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs', exact: true })).toBeVisible();

  // The profile is what was confirmed. It is a tab beside the resume that is made from it.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Resume' }).click();
  await page
    .getByRole('navigation', { name: 'Resume' })
    .getByRole('link', { name: 'Profile', exact: true })
    .click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Asha Sample' })).toBeVisible();
  await expect(page.getByText('Senior Product Manager, payments', { exact: true })).toBeVisible();
  await expect(page.getByText('Roadmapping')).toBeVisible();
  await expect(page.getByText('Pricing', { exact: true })).toHaveCount(0);
  const confirmed = page
    .getByRole('article')
    .filter({ hasText: 'Cut checkout drop-off from 31% to 22% in two quarters.' });
  await expect(confirmed).toBeVisible();
  // The resume lines behind it are one click away.
  await expect(confirmed.getByText('“Cut checkout drop-off')).toBeHidden();
  await confirmed.getByText('From your resume').click();
  await expect(confirmed.getByText('“Cut checkout drop-off')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The top bar says where we are, and home greets them by name now that they are set up.
  await expect(nav.getByRole('link', { name: 'Resume' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Asha$/ }),
  ).toBeVisible();
  await expect(
    // The last one: this file run alone, before any company's jobs were read.
    page.getByRole('heading', {
      level: 2,
      name: /^(Jobs for you|Your first jobs|No roles have been read yet)$/,
    }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a candidate edits their preferences and profile, and the changes stay', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'ravi');

  // Preferences can be set before there is a profile.
  await page.getByRole('button', { name: 'Your menu' }).click();
  await page.getByRole('link', { name: 'Preferences', exact: true }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  // What is filled in is one line each, and opens to be changed. With room several stand open
  // at once. On a phone each is a sheet, closed again before the next.
  const phone = isPhone(page);
  const inPart = async (name: string, act: () => Promise<void>) => {
    const part = page.getByRole('button', { name: new RegExp(`^${name}`) });
    if ((await part.getAttribute('aria-expanded')) === 'false') await part.click();
    await expect(page.locator(`#${name.toLowerCase()}-fields`)).toBeVisible();
    await act();
    await closeSheet(page);
  };
  await inPart('Roles', async () => {
    await page.getByLabel('Roles you want').fill('Data Analyst');
    await page.getByLabel('Roles you want').press('Enter');
  });
  await inPart('Places', () => page.getByLabel('Open to remote roles').check());
  await inPart('Pay', () => page.getByLabel(/Minimum fixed pay/).fill('18.5'));
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved.')).toBeVisible();

  // Edit: another role, an industry, notice period, current pay.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Roles.*Data Analyst/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pay.*18\.5 lakh/ })).toBeVisible();
  await inPart('Roles', async () => {
    await expect(page.getByRole('button', { name: 'Remove role Data Analyst' })).toBeVisible();
    await page.getByLabel('Roles you want').fill('Analytics Lead');
    await page.getByLabel('Roles you want').press('Enter');
    await page.getByLabel('Notice period').selectOption({ label: '30 days' });
  });
  await inPart('Companies', () =>
    page.getByRole('button', { name: 'Fintech', exact: true }).click(),
  );
  await inPart('Pay', async () => {
    await expect(page.getByLabel(/Minimum fixed pay/)).toHaveValue('18.5');
    await page.getByLabel(/Current fixed pay/).fill('16');
    await page.getByLabel(/Minimum fixed pay/).fill('20');
    // The sheet has its own way to save.
    if (phone)
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeVisible();
  });
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved.')).toBeVisible();

  await page.reload();
  // The pay now is not said on the closed line.
  await expect(page.getByRole('button', { name: /^Pay/ })).not.toContainText('16');
  await inPart('Roles', async () => {
    await expect(page.getByRole('button', { name: 'Remove role Analytics Lead' })).toBeVisible();
    await expect(page.getByLabel('Notice period')).toHaveValue('30');
  });
  await inPart('Companies', () =>
    expect(page.getByRole('button', { name: 'Fintech', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  );
  await inPart('Pay', async () => {
    await expect(page.getByLabel(/Minimum fixed pay/)).toHaveValue('20');
    await expect(page.getByLabel(/Current fixed pay/)).toHaveValue('16');
  });
  await inPart('Places', () => expect(page.getByLabel('Open to remote roles')).toBeChecked());
  // Pay never goes in the address.
  expect(new URL(page.url()).search).toBe('');

  // No resume: type the profile in, then edit it.
  await page.goto('/onboarding');
  await page.getByRole('link', { name: 'Fill it in myself' }).click();
  // One question at a time, and the resume it makes.
  await expect(page.getByRole('heading', { level: 1, name: 'Who are you?' })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Your name is needed.' })).toBeVisible();
  await page.getByLabel('Full name').fill('Ravi Example');
  await next.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Where have you worked?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add a job' }).click();
  await page.getByLabel('Company').fill('Quillstone Analytics (fictional)');
  await page.getByLabel('Job title').fill('Data Analyst');
  await page.getByLabel('Job 1 start year').fill('2021');
  await page.getByLabel('I work here now').check();
  const sheet = page.getByRole('complementary', { name: 'Your resume so far' });
  await expect(sheet.getByText('Quillstone Analytics (fictional)')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await next.click();
  // Education and skills can wait.
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'What are you good at?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save profile' }).click();

  // Preferences were already saved, so this goes straight to the profile.
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Ravi Example' })).toBeVisible();
  const job = page.getByRole('article').filter({ hasText: 'Quillstone Analytics (fictional)' });
  await expect(job.getByRole('heading', { name: 'Data Analyst' })).toBeVisible();
  await expect(job.getByText('2021 to now')).toBeVisible();

  // Edited where it is read. Closing without saving changes nothing.
  await page.getByRole('button', { name: 'Edit job 1' }).click();
  await page.getByLabel('Company').fill('Another company');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit job 1' }).click();
  await expect(page.getByLabel('Company')).toHaveValue('Quillstone Analytics (fictional)');
  await page.getByRole('button', { name: 'Add a highlight' }).click();
  await page
    .getByLabel('Job 1, highlight 1')
    .fill('Built the churn dashboard the support team opens daily.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(
    page.getByText('Built the churn dashboard the support team opens daily.').first(),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

/** The sample reading says more than this resume does, so six things in it are in doubt. */
const DIFFERENT = `Asha Sample
Product person - Pune
asha.sample@candidates.example

Summary
Product manager with 6 years in payments and checkout for small businesses.

Experience
Lantern Labs (fictional) - Senior Product Manager, Jan 2022 to now, Bengaluru
- Reduced checkout drop-off to 22% from 31% within two quarters, with design.
- Led a team of 6 across design and engineering.
Paperboat Systems - Analyst, 2018 to 2021
- Made a weekly report.

Education
B.Tech, Computer Science, Example Institute of Technology, 2014 to 2018`;

test('only what was not found is asked, one at a time, and what is left out stays out', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'doubt');
  await pasteResumeAndWait(page, DIFFERENT);
  const check = page.getByTestId('profile-check');
  const press = (name: string) => check.getByRole('button', { name, exact: true }).click();
  const kept = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/onboarding'),
  );
  await expect(check).toContainText('We read your headline as');
  await expect(check).toContainText('1 of 6');
  // The same in words at the top, where there is room for a line there.
  const phone = isPhone(page);
  if (!phone) {
    await expect(page.getByText(/Look first at the 6 we could not find/)).toBeVisible();
  }
  await press('Right');
  // The line at the top says what is left now.
  if (!phone) await expect(page.getByText(/5 of 6 are still to be looked at/)).toBeVisible();
  await expect(page.getByText(/Look first at/)).toHaveCount(0);
  await expect(check).toContainText('2 of 6');
  await expect(check.getByRole('heading')).toBeFocused();
  await kept;

  // Confirming early goes nowhere: it brings back the first line that is left.
  await check.getByRole('button', { name: /next/i }).click();
  await expect(check).toContainText('3 of 6');
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(check).toContainText('2 of 6');
  await expect(page).toHaveURL(/\/onboarding$/);

  // Said better in place.
  await press('Fix');
  await check.getByLabel('What it should say').fill('Pune');
  await press('Save');
  await expect(check).toContainText('3 of 6');
  await expect(check).toContainText('Cut checkout drop-off from 31% to 22% in two quarters.');
  await press('Leave out');
  await expect(check).toContainText('4 of 6');
  await expectNoSidewaysScroll(page);

  // Leaving halfway keeps the answers.
  await expect(async () => {
    await page.goto('/profile');
    await page.goto('/onboarding');
    await expect(check).toContainText('4 of 6', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText('3 lines left to check')).toBeVisible();

  // Confirming now says what is left and goes there: nothing is confirmed unread.
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(check.getByRole('alert')).toContainText('3 lines still need your answer');
  await expect(check).toBeInViewport();
  await expect(page).toHaveURL(/\/onboarding$/);

  // The rest can be left out, and is named before it is.
  await page.getByRole('button', { name: 'Leave out the 3 I did not check' }).click();
  const question = page.getByRole('dialog', { name: 'Leave out 3 lines?' });
  await expect(question).toContainText('Product Analyst at Paperboat Systems (fictional)');
  await question.getByRole('button', { name: 'Leave out and confirm' }).click();
  await expect(page).toHaveURL(/\/preferences$/);

  await page.goto('/profile');
  await expect(page.getByText('Pune', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Led a team of 6 across design and engineering.').first(),
  ).toBeVisible();
  for (const path of ['/profile', '/resume']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: 'Resume' })).toBeVisible();
    for (const out of ['Cut checkout drop-off', 'Paperboat Systems', 'Experiment design'])
      await expect(page.locator('main')).not.toContainText(out);
  }
});

test('a Word resume is read, and an old Word file says what to do', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'word');
  await page.goto('/onboarding');
  const file = page.getByLabel('Resume file');
  await file.setInputFiles({
    name: 'resume.doc',
    mimeType: 'application/msword',
    buffer: Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.alloc(2000),
    ]),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Save As' })).toBeVisible();

  const body = RESUME_TEXT.split('\n')
    .map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;'))
    .map((line) => `<w:p><w:r><w:t xml:space="preserve">${line}</w:t></w:r></w:p>`)
    .join('');
  const document = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  await file.setInputFiles({
    name: 'resume.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(writeZip([{ name: 'word/document.xml', content: document }])),
  });
  await page.getByRole('button', { name: 'Read my resume' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(page).toHaveURL(/\/preferences$/);

  // What they gave comes back as it was, and the resume made here is one press away.
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: /Your resume on Rolish/ })).toHaveAttribute(
    'href',
    '/resume',
  );
  const href = await page
    .getByRole('link', { name: /The resume you gave us/ })
    .getAttribute('href');
  const given = await page.request.get(href!);
  expect(given.headers()['content-type']).toContain('wordprocessingml');
  expect((await given.body()).subarray(0, 2).toString()).toBe('PK');
});

test('a resume that cannot be read says so and offers typing the profile in', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'blank');
  await page.goto('/onboarding');
  // A PDF with one empty page: the fake AI has no answer for PDFs, as a real failure would look.
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  );
  await page.getByLabel('Resume file').setInputFiles({
    name: 'resume.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  });
  await page.getByRole('button', { name: 'Read my resume' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reading your resume did not work' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Fill it in myself' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The file is kept: one press reads the same one again, and nothing is asked for.
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reading your resume' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reading your resume did not work' }),
  ).toBeVisible({ timeout: 30_000 });

  // Another way, and back, with nothing thrown away.
  await page.getByRole('link', { name: 'Paste the text' }).click();
  await expect(page.getByLabel('Resume text')).toBeVisible();
  await page.goto('/onboarding');
  await page.getByRole('link', { name: 'Try a Word file' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Try your resume another way' }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // A file of another kind is refused in the browser.
  await page.getByLabel('Resume file').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Word' })).toBeVisible();

  // The words in place of the file, and the address is the plain one again.
  await page.goto('/onboarding?way=paste');
  await page.getByLabel('Resume text').fill(RESUME_TEXT);
  await page.getByRole('button', { name: 'Read this text' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 30_000,
  });
  expect(new URL(page.url()).search).toBe('');
});

const CANDIDATE_SCREENS = [
  '/home',
  '/matches',
  '/companies',
  '/market',
  '/tracker',
  '/progress',
  '/messages',
  '/offers',
  '/resume',
  '/resume/review',
  '/resume/web',
  '/resume/linkedin',
  '/profile',
  '/preferences',
  '/network',
  '/groups',
  '/groups/browse',
  '/groups/new',
  '/groups/party',
  '/insiders',
  '/insiders/offer',
  '/invite-friends',
  '/connect-ai',
  '/plans',
  '/account',
  '/how-it-works',
];

test('no screen of a candidate is wider than a phone', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000);
  seedMatches(await signInAsNew(page, browser, baseURL!, 'narrow'));
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of CANDIDATE_SCREENS) {
      await test.step(`${path} at ${width}`, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
        await expectNoSidewaysScroll(page);
      });
    }
  }
});
