import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, test, type Locator, type Page } from './test';
import { listZip, writeZip } from '../src/lib/zip';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  readSignInCode,
  requestCode,
  signInAsNew,
  openMore,
  isPhone,
} from './helpers';
import { closeSheet } from './pitch-panels';

function runScript(...args: string[]): void {
  execFileSync('npx', ['tsx', ...args], {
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

const saved = (page: Page) => expect(page.getByTestId('resume-status')).toHaveText('Saved');
const preview = (page: Page) => page.getByTestId('resume-preview');
async function downloaded(page: Page, button: Locator): Promise<{ name: string; bytes: Buffer }> {
  const waiting = page.waitForEvent('download');
  await button.click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

test('a resume is set up, downloaded, and put on the web and taken down', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL!, 'resume');

  // Nothing to show yet: one way forward.
  await page.goto('/resume');
  await expect(page.getByRole('heading', { name: 'Your resume starts here' })).toBeVisible();
  runScript('scripts/e2e-seed-matches.ts', email);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Resume' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The types stand by the story they tell, each with the person's own words, and two of them
  // are compared before one is used. It is on the page at once, and stays after a reload.
  await expect(preview(page)).toContainText('Cut checkout drop-off from 31% to 22%');
  await expect(preview(page)).not.toContainText('Key results');
  await expect(page.getByTestId('resume-type')).toContainText('Safe for online forms');
  await page.getByRole('button', { name: /^See all \d+ types$/ }).click();
  const kinds = page.getByTestId('resume-types');
  await expect(kinds.getByRole('button', { name: 'Big numbers', exact: true })).toBeVisible();
  await kinds.getByRole('button', { name: 'Steady career', exact: true }).click();
  await kinds.getByRole('button', { name: 'Results, then jobs', exact: true }).click();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByTestId('resume-compare')).toContainText('Comes first');
  await expectNoSidewaysScroll(page);
  await page.getByTestId('resume-compare').getByRole('button', { name: /^Use/ }).last().click();
  await expect(page.getByTestId('resume-type')).toContainText('Results, then jobs');
  await expect(preview(page)).toContainText('Key results');
  await page.getByTitle('Green').click();

  // A project and marks are typed here, and are on the page at once.
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Add a project' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Refund tracker');
  await page.getByLabel('What you did').fill('Built it in Go\nUsed by 300 people');
  await expect(preview(page)).toContainText('Used by 300 people');
  await closeSheet(page);
  await page.getByRole('button', { name: 'Education', exact: true }).click();
  await page
    .getByLabel(/^Marks/)
    .first()
    .fill('8.4 CGPA');
  await expect(preview(page)).toContainText('8.4 CGPA');
  await closeSheet(page);

  // What to improve is one press away, and a way to be reached is looked for there.
  await expect(page.getByTestId('review-entry')).toContainText('to improve');
  await page.getByRole('button', { name: 'Contact', exact: true }).click();
  await page.getByLabel('Email').fill('not an address');
  await expect(page.getByText('Check the email address.')).toBeVisible();
  await expect(page.getByTestId('resume-status')).toContainText('Not saved');
  await page.getByLabel('Email').fill('asha.reach@example.test');
  await expect(preview(page)).toContainText('asha.reach@example.test');
  await closeSheet(page);

  // A line is left out of the resume, not of the profile.
  await page.getByRole('button', { name: 'Experience', exact: true }).click();
  await page.getByText('3 of 3 lines').click();
  await page
    .getByRole('checkbox', { name: 'Led a team of 6 across design and engineering.' })
    .uncheck();
  await expect(preview(page)).not.toContainText('Led a team of 6');
  await closeSheet(page);
  await page.getByRole('button', { name: 'Skills', exact: true }).click();
  await page.getByRole('button', { name: 'Move Experiment design up' }).click();
  await expect(preview(page)).toContainText(/Experiment design\s*SQL/);
  await saved(page);
  await page.reload();
  await expect(page.getByTestId('resume-type')).toContainText('Results, then jobs');
  await expect(preview(page)).not.toContainText('Led a team of 6');
  await expect(preview(page)).toContainText(/Experiment design\s*SQL/);

  // A part pressed on the page opens beside it, whatever stood there.
  await preview(page).getByText('asha.reach@example.test').click();
  await expect(page.getByRole('button', { name: 'Contact', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  // The three files, under the person's name, with what is on screen. A change made just
  // before the press is in them.
  await page.getByLabel('Phone').fill('+91 98765 43210');
  await closeSheet(page);
  await openMore(page, 'Other kinds of file');
  const text = await downloaded(page, page.getByRole('button', { name: 'Plain text' }));
  expect(text.name).toBe('Asha Sample - Resume.txt');
  expect(text.bytes.toString()).toContain('+91 98765 43210');
  expect(text.bytes.toString()).not.toContain('Led a team of 6');
  const pdf = await downloaded(page, page.getByRole('button', { name: 'Download PDF' }));
  expect(pdf.name).toBe('Asha Sample - Resume.pdf');
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  await openMore(page, 'Other kinds of file');
  const word = await downloaded(page, page.getByRole('button', { name: 'Word' }));
  expect(word.name).toBe('Asha Sample - Resume.docx');
  expect(listZip(word.bytes)?.map((file) => file.name)).toContain('word/document.xml');

  // On the web: what will be public is shown first, with no contact line that was not chosen.
  await page.getByRole('link', { name: 'Web resume' }).click();
  await expect(page).toHaveURL(/\/resume\/web$/);
  const web = page.getByTestId('web-preview');
  await expect(web).toContainText('Asha Sample');
  await expect(web).not.toContainText('asha.reach@example.test');
  await page.getByLabel('Address').fill('admin');
  await expect(page.getByText('That address is kept for Rolish.')).toBeVisible();
  const address = `asha-${Date.now()}`;
  await page.getByLabel('Address').fill(address);
  await page.getByRole('checkbox', { name: /^Email/ }).check();
  await expect(web).toContainText('asha.reach@example.test');
  // A phone number is there already, so only what is missing is offered.
  await expect(page.getByRole('link', { name: 'Add a link to your resume' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  // A phone shows it as a phone does, with no choice of screen.
  const asPhone = page.getByText('Phone', { exact: true }).first();
  if (isPhone(page)) await expect(asPhone).toBeHidden();
  else await asPhone.click();
  await expect(web).toContainText('Asha Sample');
  await expectNoSidewaysScroll(page);
  // Another design is one press, and it is the one that goes on the web.
  await page
    .locator('label', { has: page.getByRole('radio', { name: 'Data', exact: true }) })
    .click();
  await expect(page.getByRole('radio', { name: 'Data', exact: true })).toBeChecked();
  await expect(web.locator('.wr-data')).toBeVisible();
  // What they look for, and a part that is moved and one that is left off.
  await page.getByRole('button', { name: 'Parts', exact: true }).click();
  await page.getByLabel('Looking for').fill('Product roles in Pune, from March');
  await expect(web).toContainText('Product roles in Pune, from March');
  await page.getByRole('button', { name: 'Move Skills up' }).click();
  await page.getByRole('checkbox', { name: 'Show Education' }).uncheck();
  await expect(web.getByRole('heading', { name: 'Education' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('web-link')).toHaveAttribute('href', `${baseURL}/r/${address}`);
  // They are brought to it, wherever they pressed.
  await expect(page.getByTestId('web-link')).toBeFocused();
  await expect(page.getByTestId('web-link')).toBeInViewport();
  // A long address does not push the page, and the bar under it, off a phone.
  await expectNoSidewaysScroll(page);

  // Anybody can read it, on a phone too, and search engines are kept out.
  const visitor = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 } });
  const outside = await visitor.newPage();
  const response = await outside.goto(`/r/${address}`);
  expect(response?.status()).toBe(200);
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(outside.getByRole('heading', { level: 1, name: 'Asha Sample' })).toBeVisible();
  const write = outside.getByRole('link', { name: 'asha.reach@example.test' });
  await expect(write).toBeVisible();
  await expect(outside.locator('body')).not.toContainText('98765');
  await expect(outside.locator('body')).not.toContainText('Led a team of 6');
  expect(await outside.locator('script').count()).toBe(1);
  // Its own script ran, under the same rules as every other page.
  await expect(outside.locator('.wr.is-live')).toBeVisible();
  await expect(outside.locator('.wr-data')).toBeVisible();
  await expect(outside.locator('body')).toContainText('Product roles in Pune, from March');
  await expect(outside.getByRole('heading', { name: 'Education' })).toHaveCount(0);
  expect(await visitor.cookies()).toEqual([]);
  await expectNoSidewaysScroll(outside);
  const file = await downloaded(outside, outside.getByRole('link', { name: /PDF$/ }).first());
  expect(file.name).toBe('Asha Sample - Resume.pdf');

  // A later change waits until the page is updated.
  await page.getByRole('link', { name: 'Resume', exact: true }).first().click();
  await expect(page).toHaveURL(/\/resume$/);
  await expect(preview(page)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Summary' }).uncheck();
  await saved(page);
  await outside.reload();
  await expect(outside.getByText('Product manager with 6 years in payments').first()).toBeVisible();
  await page.goto('/resume/web');
  await expect(page.getByText('Your page has changes that people cannot see yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Update the page' }).click();
  await expect(page.getByText('Your page has changes that people cannot see yet.')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Up to date' })).toBeDisabled();
  await outside.reload();
  await expect(outside.getByText('Product manager with 6 years in payments')).toHaveCount(0);

  // Down at once, and then like an address nobody ever had.
  await page.getByRole('button', { name: 'Take it down' }).click();
  await page.getByRole('button', { name: 'Yes, take it down' }).click();
  await expect(page.getByRole('button', { name: 'Publish' })).toBeVisible();
  const gone = await outside.goto(`/r/${address}`);
  expect(gone?.status()).toBe(404);
  const words = await outside.locator('body').innerText();
  expect((await outside.goto('/r/nobody-has-this'))?.status()).toBe(404);
  expect(await outside.locator('body').innerText()).toBe(words);
  await visitor.close();
});

test('a story with a picture is written beside the page, and people can open it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'resume-story');
  runScript('scripts/e2e-seed-matches.ts', email);
  await page.goto('/resume/web', { waitUntil: 'networkidle' });
  const web = page.getByTestId('web-preview');
  // Their summary says other years than their dates: the page keeps theirs, and only they are told.
  await expect(page.getByTestId('years-note')).toContainText(/^You wrote 6 years\. .*\d+ years/);
  await expect(web).not.toContainText('Your job dates');
  await page
    .locator('label', { has: page.getByRole('radio', { name: 'Creative', exact: true }) })
    .click();
  await expect(web.locator('.wr-creative')).toBeVisible();
  await page.getByRole('button', { name: 'Work', exact: true }).click();
  // Their resume has figures, so none is asked for.
  await expect(page.getByTestId('figure-question')).toHaveCount(0);
  await page.getByLabel('You in one line').fill('I make paying simple.');
  await expect(web).toContainText('I make paying simple.');

  // One story at a time, and the page shows the one being written.
  await page.getByRole('button', { name: 'Add a story' }).click();
  await expect(page.getByLabel('Name of the story')).toBeFocused();
  await page.getByLabel('Name of the story').fill('Paid the same day');
  await page.getByLabel('What you did').fill('I sat with forty shopkeepers.');
  await expect(web.getByRole('dialog')).toContainText('I sat with forty shopkeepers.');
  // Writing goes on: the open page does not take the keyboard.
  await expect(page.getByLabel('What you did')).toBeFocused();
  await page.getByTestId('story-picture-file').setInputFiles({
    name: 'shop.png',
    mimeType: 'image/png',
    buffer: await sharp({
      create: { width: 1600, height: 1000, channels: 3, background: '#88a090' },
    })
      .png()
      .toBuffer(),
  });
  await page.getByLabel('What picture 1 shows').fill('A shop at noon');
  await expect(web.getByRole('dialog')).toContainText('A shop at noon');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(web.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add a story' }).click();
  await page.getByLabel('Name of the story').fill('Fewer forms');
  await page.getByLabel('In one line').fill('Nine papers became two.');
  await page.getByRole('button', { name: 'All stories' }).click();
  await page.getByRole('button', { name: 'Move Fewer forms up' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'number 1 of 2' })).toHaveCount(1);
  await page.getByLabel('Video').fill('https://example.test/film');
  await expect(page.getByText('Use a YouTube or Vimeo link.')).toBeVisible();
  await page.getByLabel('Video').fill('');

  const address = `asha-t${Date.now()}`;
  await page.getByLabel('Address').fill(address);
  await page.getByRole('checkbox', { name: 'Nobody can contact me from this page' }).check();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('web-link')).toBeVisible();

  const visitor = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  const outside = await visitor.newPage();
  const problems: string[] = [];
  outside.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await outside.goto(`/r/${address}`);
  const card = outside.getByRole('link', { name: /Paid the same day/ }).first();
  await card.focus();
  await outside.keyboard.press('Enter');
  const story = outside.getByRole('dialog');
  await expect(story).toContainText('I sat with forty shopkeepers.');
  await expect(outside).toHaveURL(/#story-/);
  const shop = story.getByRole('img', { name: 'A shop at noon' });
  await expect
    .poll(() => shop.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(1000);
  await expectNoSidewaysScroll(outside);
  await story.getByRole('button', { name: 'Next story' }).click();
  await expect(outside.getByRole('dialog')).toContainText('Nine papers became two.');
  await outside.keyboard.press('Escape');
  await expect(outside.getByRole('dialog')).toHaveCount(0);
  expect(problems).toEqual([]);
  await visitor.close();

  // Without a script every story is there to read.
  const plain = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto(`/r/${address}`);
  await expect(still.getByText('I sat with forty shopkeepers.').first()).toBeVisible();
  await plain.close();
});

test('staff take a page down, and its owner is told and cannot put it back', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'resume-staff');
  runScript('scripts/e2e-seed-matches.ts', email);
  await page.goto('/resume/web');
  const address = `asha-s${Date.now()}`;
  await page.getByLabel('Address').fill(address);
  // Nothing goes live until it is said how people can reach them, or that nobody can.
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'how people can reach' })).toBeVisible();
  await expect(page.getByTestId('web-link')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Nobody can contact me from this page' }).check();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('web-link')).toBeVisible();

  const context = await browser.newContext({ baseURL });
  const desk = await context.newPage();
  const staff = fictionalEmail('desk');
  runScript('scripts/staff.ts', 'add', staff, 'Desk', 'Sample');
  await requestCode(desk, staff);
  await desk.getByLabel('Code').fill(await readSignInCode(browser, baseURL!, staff));
  await desk.getByRole('button', { name: 'Sign in' }).click();
  await expect(desk).toHaveURL(/\/staff$/);
  await desk.goto('/staff/pages');
  await desk.getByLabel('Address or link').fill(`${baseURL}/r/${address}`);
  await desk.getByRole('button', { name: 'Find' }).click();
  const row = desk.getByTestId('staff-web-page').filter({ hasText: address }).first();
  await row.getByText('Take it down…').click();
  const question = desk.getByRole('alertdialog');
  await question.getByLabel('Reason').selectOption('other_people');
  await question.getByRole('button', { name: /Yes, take it down/ }).click();
  await expect(row.getByText('Down', { exact: true })).toBeVisible();

  expect((await desk.request.get(`/r/${address}`)).status()).toBe(404);
  await page.reload();
  await expect(page.getByTestId('web-blocked')).toContainText('private details of other people');
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);

  await row.getByRole('button', { name: /Allow again/ }).click();
  await expect(row.getByText('Not published')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Publish' })).toBeVisible();
  await context.close();
});

test('a LinkedIn export becomes a draft to check', async ({ page, browser, baseURL }) => {
  await signInAsNew(page, browser, baseURL!, 'resume-linkedin');
  // A file given before the page's script is up is not seen by it.
  await page.goto('/onboarding', { waitUntil: 'networkidle' });
  const input = page.getByTestId('linkedin-file');
  await input.setInputFiles({
    name: 'x.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('nope'),
  });
  await expect(page.getByText(/no profile in that file/)).toBeVisible();
  await input.setInputFiles({
    name: 'export.zip',
    mimeType: 'application/zip',
    buffer: writeZip([
      {
        name: 'Profile.csv',
        content:
          'First Name,Last Name,Headline,Summary,Geo Location\nAsha,Sample,Product manager,Eight years in payments,Bengaluru',
      },
      {
        name: 'Positions.csv',
        content:
          'Company Name,Title,Description,Location,Started On,Finished On\nLantern Labs,Product Manager,Cut drop-off by 9%,Bengaluru,Mar 2022,',
      },
    ]),
  });
  await expect(page.getByRole('heading', { name: 'Check your profile' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Job 1' }).getByText('Lantern Labs', { exact: true }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a resume without a figure is asked for one, and the answer is a line of that job', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'resume-figure');
  runScript('scripts/e2e-weak-resume.ts', email, 'no-figures');
  const question = page.getByTestId('figure-question');
  const web = page.getByTestId('web-preview');
  const openWork = async () => {
    await page.goto('/resume/web', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Work', exact: true }).click();
    await expect(page.getByLabel('You in one line')).toBeVisible();
  };
  // The choices save themselves a moment after the last change.
  // On a slow computer the save of an earlier change can still be on its way: `says` tells them apart.
  const kept = (says = '') =>
    page.waitForResponse(
      (answered) =>
        answered.request().method() === 'POST' &&
        answered.url().includes('/resume/web') &&
        (answered.request().postData() ?? '').includes(says),
    );
  await openWork();
  const answer = question.getByLabel('How many people used it, or how much time did it save?');
  await expect(question).toContainText('“Built the refunds page”');
  const low = (await answer.boundingBox())!.height;
  await answer.fill('Used by 40 shops & saved <2 hours> a day');
  await expect(web).toContainText('Used by 40 shops & saved <2 hours> a day');
  await expect(web).not.toContainText('How many people used it');
  // The preview goes to the figure by itself, and says it large.
  await web.evaluate((box) => box.scrollTo({ top: box.scrollHeight, behavior: 'instant' }));
  await answer.fill(
    'Used by 40 shops & saved <2 hours> a day, every day of the week and on holidays',
  );
  expect((await answer.boundingBox())!.height).toBeGreaterThan(low + 15);
  await expect(web.locator('.da-top b, .pr-figure, .cr-top b').first()).toHaveText('40');
  await expect
    .poll(() =>
      web.evaluate((box) => {
        const at = box.querySelector('.da-top b, .pr-figure, .cr-top b')!.getBoundingClientRect();
        const seen = box.getBoundingClientRect();
        return at.top >= seen.top && at.bottom <= seen.bottom;
      }),
    )
    .toBe(true);
  let saving = kept('a day"');
  await answer.fill('Used by 40 shops & saved <2 hours> a day');
  // There is a figure now, and what they typed can still be changed.
  await expect(answer).toBeVisible();
  await expect(question.getByRole('button', { name: 'Not now' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await saving;
  await openWork();
  await expect(answer).toHaveValue('Used by 40 shops & saved <2 hours> a day');

  await answer.fill('');
  saving = kept();
  await question.getByRole('button', { name: 'Not now' }).click();
  await expect(question).toHaveCount(0);
  await expect(web).not.toContainText('Used by 40 shops');
  await saving;
  await openWork();
  await expect(question).toHaveCount(0);
});

test('a page with nothing but a name is asked about before it goes up', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL!, 'resume-name');
  runScript('scripts/e2e-weak-resume.ts', email, 'only-name');
  await page.goto('/resume/web', { waitUntil: 'networkidle' });
  await page.getByLabel('Address').fill(`only-t${Date.now()}`);
  await page.getByRole('checkbox', { name: 'Nobody can contact me from this page' }).check();
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  const warning = page.getByRole('alertdialog');
  await publish.click();
  await expect(warning).toContainText(
    'Your page shows only your name. Add a job or a project first.',
  );
  await warning.getByRole('button', { name: 'Add my work' }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByLabel('You in one line')).toBeVisible();
  await expect(page.getByTestId('web-link')).toHaveCount(0);

  await publish.click();
  await warning.getByRole('button', { name: 'Publish anyway' }).click();
  await expect(page.getByTestId('web-link')).toBeVisible();
});
