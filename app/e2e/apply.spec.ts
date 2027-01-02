import { expect, test, type APIRequestContext, type Page } from './test';
import { look, seedMatches, signInAsNew } from './helpers';

/**
 * "Ready to apply". No page of a job site is ever opened here: every address but our own is
 * stopped, and the runner is this test, speaking to our own endpoints.
 */

const POST = `Growth Product Manager at Harbourline Foods, Pune
Salary: 24-32 LPA
- Own the checkout and the first order of new customers
- SQL and experiment design, pricing and merchant onboarding`;
const TITLE = 'Growth Product Manager';

async function keepInside(page: Page, baseURL: string): Promise<string[]> {
  const asked: string[] = [];
  const own = new URL(baseURL).host;
  await page.context().route(
    (url) => url.protocol.startsWith('http') && url.host !== own,
    (route) => {
      asked.push(route.request().url());
      return route.fulfill({
        contentType: 'text/html',
        body: '<title>Stopped by the test</title>',
      });
    },
  );
  return asked;
}

/** By link first, as a person would. A site that does not want to be read asks for the text. */
async function addJob(page: Page, link: string, text: string): Promise<void> {
  await page.goto('/ready/add');
  await page.getByLabel('Link to the job, or its whole text').fill(link);
  await page.getByRole('button', { name: 'Read the job' }).click();
  await page.getByLabel('Text of the job').fill(text);
  await page.getByRole('button', { name: 'Read the job' }).click();
  await page.getByRole('button', { name: 'Add to my jobs' }).click();
  await expect(page).toHaveURL(/\/ready\/\d+$/, { timeout: 30_000 });
}

const readyRow = (page: Page) =>
  page.locator('[data-testid^="ready-"]').filter({ hasText: 'Harbourline Foods' });

test('a job is pasted, made ready, opened, marked as applied and seen in Applications', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const asked = await keepInside(page, baseURL as string);
  const email = await signInAsNew(page, browser, baseURL as string, 'ready');
  await page.goto('/ready');
  await expect(page.getByText("Your profile isn't confirmed yet")).toBeVisible();
  seedMatches(email);

  await page.goto('/home');
  await expect(page.getByTestId('home-ready')).toBeVisible();
  await look(page, 'home');
  await page.getByTestId('home-ready').click();
  await expect(page.getByRole('heading', { name: 'Pick more jobs' })).toBeVisible();
  await look(page, 'ready-first');

  await page.goto('/ready/add');
  await look(page, 'add');
  // Foundit does not want its pages read, and there the person fills in the form themself.
  await addJob(
    page,
    'https://www.foundit.in/job/growth-product-manager-harbourline-30122651',
    POST,
  );
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await look(page, 'job-get');
  await page.getByRole('button', { name: 'Get ready' }).click();
  await expect(page.getByTestId('ready-resume')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Why this role' })).toHaveValue(
    /I cut checkout drop-off/,
  );
  // What the AI made up is not in it.
  await expect(page.getByTestId('ready-resume')).not.toContainText('300%');
  await expect(page.getByRole('button', { name: 'Apply for me' })).toHaveCount(0);
  await expect(page.getByTestId('before-sending')).toContainText('You fill it in and send it');
  await look(page, 'job-ready');

  const file = await page.request.get(`/api${new URL(page.url()).pathname}/pdf`);
  expect(file.headers()['content-type']).toContain('application/pdf');

  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Open it myself' }).click();
  await (await opened).close();
  expect(asked.some((url) => url.startsWith('https://www.foundit.in/job/'))).toBe(true);
  await expect(page.getByRole('group', { name: 'Did you apply?' })).toBeVisible();
  await look(page, 'job-asked');
  await page.goto('/ready');
  await expect(readyRow(page)).toContainText('Confirm');
  await readyRow(page).getByRole('link').click();
  await page.getByRole('button', { name: 'Yes, I applied' }).click();
  await expect(page.getByRole('heading', { name: 'You applied' })).toBeVisible();

  await page.goto('/tracker');
  const row = page.getByTestId('tracker-row').filter({ hasText: TITLE });
  await expect(row).toBeVisible();
  await page.goto('/ready');
  await expect(readyRow(page)).toContainText('Foundit');
  await look(page, 'ready-applied');
});

test('several are chosen with a count, and what forms ask is answered once', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await keepInside(page, baseURL as string);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'ready-many'));
  await page.goto('/ready');
  const ticks = page.getByRole('checkbox');
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  await expect(page.getByTestId('get-ready-bar')).toContainText('2 chosen.');
  await expect(page.getByTestId('get-ready-bar')).toContainText('AI uses 2 of 20 left today');
  await look(page, 'ready-chosen');
  await page.getByRole('button', { name: 'Get 2 ready' }).click();
  await expect(
    page.getByRole('region', { name: 'Check and send' }).getByRole('listitem'),
  ).toHaveCount(2, { timeout: 60_000 });

  await page.goto('/ready/answers');
  await page.getByLabel('Notice period').fill('30');
  await page.getByLabel('Expected pay a year').fill('48');
  await page.getByLabel('Right to work').fill('Indian citizen');
  await look(page, 'answers');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved. Every form gets these.')).toBeVisible();

  await page.goto('/ready/sites');
  await look(page, 'sites-first');
  const list = page.getByRole('list', { name: 'Your sites' });
  await expect(list.getByRole('button', { name: /Naukri/ })).toHaveCount(1);
  await list.getByRole('button', { name: /Naukri/ }).click();
  await page.getByRole('button', { name: 'I use Naukri' }).click();
  await expect(page.getByRole('heading', { name: 'You use this site' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list.getByRole('button', { name: /Naukri/ })).toContainText('You use it');
  await page.waitForTimeout(400);
  await look(page, 'sites');

  await page.goto('/ready/add?from=email');
  await page
    .getByLabel('The email')
    .fill(
      [
        'Jobs for you on Naukri',
        '',
        'Pricing Manager <https://www.naukri.com/job-listings-pricing-manager-example-foods-pune-301226500001>',
        'Example Foods',
        'Pune',
      ].join('\n'),
    );
  await look(page, 'mail');
  await page.getByRole('button', { name: 'Find the jobs' }).click();
  await expect(page.getByRole('heading', { name: '1 job from Naukri' })).toBeVisible();
  await look(page, 'mail-found');
  await page.getByRole('button', { name: 'Add 1 job' }).click();
  await expect(page).toHaveURL(/\/ready$/, { timeout: 30_000 });
  await expect(page.getByText('Pricing Manager', { exact: true })).toBeVisible();
});

test('Rolish applies after a yes: it asks what it does not know, and ends as applied', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(300_000);
  await keepInside(page, baseURL as string);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'for-me'));
  const link = (n: number) =>
    `https://www.naukri.com/job-listings-growth-product-manager-harbourline-foods-pune-30122650${1000 + n}`;
  await addJob(page, link(1), POST);
  const address = page.url();
  await page.getByRole('button', { name: 'Get ready' }).click();
  await expect(page.getByTestId('ready-resume')).toBeVisible();
  await look(page, 'job-for-me');

  // The rules of the site are read before the first yes.
  await page.getByRole('button', { name: 'Apply for me' }).click();
  const question = page.getByRole('alertdialog', { name: 'Let Rolish apply on Naukri?' });
  await expect(question).toContainText('Naukri could limit or close your account');
  await expect(question).toContainText('never sees your password');
  await expect(question).toContainText('It replaces the resume that recruiters find');
  await expect(question).toContainText('you press send');
  await page.waitForTimeout(400);
  await look(page, 'allow');
  // Nothing is chosen for them, and an update needs the one that goes back.
  await question.getByRole('button', { name: 'Allow and apply' }).click();
  await expect(question).toContainText('Choose what happens to your Naukri resume.');
  await question.getByLabel(/Update my Naukri resume/).check();
  await question.getByRole('button', { name: 'Allow and apply' }).click();
  await expect(question).toContainText('Choose the resume that goes back');
  await page.getByTestId('usual-resume-file').setInputFiles({
    name: 'My usual resume.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 the usual one'),
  });
  await expect(question.getByLabel(/My usual resume\.pdf/)).toBeChecked({ timeout: 30_000 });
  await look(page, 'allow-resume');
  await question.getByRole('button', { name: 'Allow and apply' }).click();
  await expect(page.getByRole('heading', { name: 'In line to be sent' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Connect Chrome' })).toBeVisible();
  await look(page, 'task-in-line');

  const runner = await connect(page, request);
  const { task } = await runner('/next', { sites: ['naukri', 'lever'] });
  expect(task).toMatchObject({ site: 'naukri', url: link(1), title: TITLE });
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'Filling in Naukri' })).toBeVisible();
  expect(task.profileResume.name).toMatch(
    /^[A-Z][A-Za-z-]+-Resume-\d{1,2}[A-Z][a-z]{2}-\d{6}\.pdf$/,
  );
  await runner(`/${task.id}/report`, { state: 'updating_resume' });
  await expect(page.getByRole('heading', { name: 'Updating your Naukri resume' })).toBeVisible({
    timeout: 20_000,
  });
  await look(page, 'task-updating');
  await look(page, 'task-filling');

  // The screen turns by itself.
  await runner(`/${task.id}/report`, {
    state: 'needs_you',
    reason: 'question',
    questions: [
      { question: 'How many years have you worked with SQL?' },
      { question: 'Can you work from the Pune office?', options: ['Yes', 'No'] },
    ],
  });
  const needs = page.getByTestId('needs-you');
  await expect(needs).toContainText('They ask a few more things', { timeout: 20_000 });
  await needs.getByLabel('How many years have you worked with SQL?').fill('6');
  await needs.getByLabel('Can you work from the Pune office?').selectOption('Yes');
  await look(page, 'task-questions');
  await page.goto('/ready');
  await expect(page.getByRole('region', { name: 'Needs you' })).toContainText('Answer');
  await look(page, 'ready-needs-you');
  await page.goto(address);
  await needs.getByLabel('How many years have you worked with SQL?').fill('6');
  await needs.getByLabel('Can you work from the Pune office?').selectOption('Yes');
  await needs.getByRole('button', { name: 'Save and go on' }).click();
  await expect(page.getByRole('heading', { name: 'In line to be sent' })).toBeVisible();

  const again = (await runner('/next', { sites: ['naukri'] })).task;
  expect(again.id).toBe(task.id);
  expect(again.answers).toHaveLength(2);
  // The first one on Naukri is left open for the person, and no other goes there before it.
  expect(again.mayPress).toBe(false);
  await putThere(runner, again);
  await runner(`/${task.id}/report`, { state: 'needs_you', reason: 'send' });
  await page.goto(address);
  await expect(needs).toContainText('Filled in. You press send');
  await look(page, 'task-send');
  expect((await runner('/list', {})).needsYou).toMatchObject([{ id: task.id, reason: 'send' }]);
  expect((await runner('/next', { sites: ['naukri'] })).task).toBeNull();
  await runner(`/${task.id}/report`, { state: 'applied', proof: 'You have successfully applied' });
  await page.goto('/tracker');
  await expect(page.getByTestId('tracker-row').filter({ hasText: TITLE })).toBeVisible();

  // Two more are read one after the other, and one press sends the good ones.
  for (const n of [2, 3]) {
    await addJob(page, link(n), POST.replace('Growth', n === 2 ? 'Senior Growth' : 'Lead Growth'));
    await page.getByRole('button', { name: 'Get ready' }).click();
    await expect(page.getByTestId('ready-resume')).toBeVisible();
  }
  await page.goto('/ready');
  await look(page, 'ready-two');
  await page.getByRole('link', { name: 'Read and apply to 2' }).click();
  await expect(page.getByText('1 of 2')).toBeVisible();
  await look(page, 'look-first');
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByText('2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await look(page, 'look-last');
  await expect(page.getByTestId('before-sending')).toContainText('goes on your Naukri profile as');
  await page.getByRole('button', { name: 'Apply to 2 for me' }).click();
  await expect(page.getByRole('heading', { name: '2 are in line' })).toBeVisible();
  // The page reads its list again, now empty, and must still say what was done.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await expect(page.getByRole('heading', { name: '2 are in line' })).toBeVisible();
  await page.getByRole('link', { name: 'See how they go' }).click();
  await expect(page.getByRole('region', { name: 'On its way' }).getByRole('listitem')).toHaveCount(
    2,
  );
  await look(page, 'ready-moving');
  const second = (await runner('/next', { sites: ['naukri'] })).task;
  expect(second).toMatchObject({ mayPress: true, resumed: false });
  await putThere(runner, second);
  await runner(`/${second.id}/report`, { state: 'submitting' });
  await runner(`/${second.id}/report`, { state: 'unconfirmed' });
  await page.goto('/ready');
  await page
    .getByRole('region', { name: 'Needs you' })
    .getByRole('link', { name: /Growth/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Did it go through?' })).toBeVisible();
  await look(page, 'task-unconfirmed');
  const unclear = page.url();

  await page.goto('/ready/sites');
  await look(page, 'sites-on');
  await page.getByRole('button', { name: /^LinkedIn/ }).click();
  await expect(page.getByText('It can restrict or close your account.')).toBeVisible();
  await page.waitForTimeout(400);
  await look(page, 'site-linkedin');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Naukri/ }).click();
  await expect(page.getByText('A job’s resume is on your profile')).toBeVisible();
  await page.waitForTimeout(400);
  await look(page, 'site-naukri');
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Off. Nothing more goes out there.')).toBeVisible();
  expect(await runner('/next', { sites: ['naukri'] })).toEqual({ task: null, restore: null });

  // Once the unclear one is settled the usual one goes back, also with Naukri off.
  await page.goto(unclear);
  await page.getByRole('button', { name: 'Yes, it is there' }).click();
  await expect(page.getByRole('heading', { name: 'You applied' })).toBeVisible();
  const { restore } = await runner('/next', { sites: ['naukri'] });
  expect(restore).toMatchObject({
    purpose: 'usual',
    resume: { name: expect.stringMatching(/^My usual resume-\d{1,2}[A-Z][a-z]{2}-\d{6}\.pdf$/) },
  });
  await runner('/restore/report', { state: 'not_restored', reason: 'changed_page' });
  await page.goto('/ready');
  const card = page.getByTestId('put-it-back');
  await expect(card).toContainText('Put your usual resume back on Naukri');
  await look(page, 'put-it-back');
  await card.getByRole('button', { name: 'Let Rolish try again' }).click();
  await expect(card).toHaveCount(0);
  const retry = (await runner('/next', { sites: ['naukri'] })).restore;
  await runner('/restore/report', { ...shown(retry.resume), state: 'restored' });
  await page.goto('/ready/sites?site=naukri');
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.getByText(/Your usual one went back on/)).toBeVisible();
});

type Runner = Awaited<ReturnType<typeof connect>>;
interface GivenFile {
  name: string;
  version: string;
}
const shown = ({ name, version }: GivenFile) => ({
  fileName: name,
  shownDate: 'Uploaded on Dec 31, 2026',
  version,
});
async function putThere(runner: Runner, task: { id: number; profileResume: GivenFile | null }) {
  if (!task.profileResume) return;
  await runner(`/${task.id}/report`, { state: 'updating_resume' });
  await runner(`/${task.id}/report`, { state: 'resume_ready', ...shown(task.profileResume) });
}

/** Pair a browser as the extension does, and speak for it. */
async function connect(page: Page, request: APIRequestContext) {
  await page.goto('/network/side-panel');
  await expect(page.getByRole('link', { name: 'Add to Chrome' })).toHaveAttribute(
    'href',
    /^https:\/\/chromewebstore\.google\.com\/detail\/.+\/[a-p]{32}$/,
  );
  const made = page.waitForResponse((response) => response.request().method() === 'POST');
  await page.getByRole('button', { name: /code/i }).first().click();
  await made;
  const code = await page.getByTestId('pairing-code').innerText();
  const paired = await request.post('/api/panel/v1/pair', {
    data: { code, deviceLabel: 'Chrome on a test' },
  });
  const { token } = (await paired.json()) as { token: string };
  return async (path: string, data: object) => {
    const answer = await request.post(`/api/panel/apply${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data,
    });
    expect(answer.status(), await answer.text()).toBe(200);
    return answer.json();
  };
}

test('where Rolish does not know the form, the person sends it and only says so', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(240_000);
  await keepInside(page, baseURL as string);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'by-hand'));
  await addJob(page, 'https://www.foundit.in/job/growth-product-manager-pune-30122651', POST);
  const address = page.url();
  await page.getByRole('button', { name: 'Get ready' }).click();
  await page.getByRole('button', { name: 'Open it in my Chrome' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'In line to be opened' })).toBeVisible();

  const runner = await connect(page, request);
  const { task } = await runner('/next', { sites: ['foundit'] });
  expect(task).toMatchObject({ site: 'foundit', mayPress: false });
  await runner(`/${task.id}/report`, { state: 'needs_you', reason: 'by_hand' });
  await page.goto(address);
  const needs = page.getByTestId('needs-you');
  await expect(needs).toContainText('Did you send it?');
  await look(page, 'task-by-hand');
  await needs.getByRole('link', { name: 'Not yet' }).click();
  await expect(page.getByRole('region', { name: 'Needs you' })).toContainText('Send it');
  await page.goto(address);
  await needs.getByRole('button', { name: 'Yes, I sent it' }).click();
  await expect(page.getByRole('main')).toContainText(
    'You told us so. We have no confirmation from Foundit.',
  );
  await look(page, 'job-told-us');
  const { sites } = await runner('/list', {});
  expect(sites.find((one: { site: string }) => one.site === 'foundit')).toMatchObject({
    isOn: true,
    usedToday: 1,
    mayPress: false,
  });
});

test('the Naukri resume is updated once to try it, with no application', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(240_000);
  await keepInside(page, baseURL as string);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'try-naukri'));
  const runner = await connect(page, request);
  await page.goto('/ready/sites?site=naukri');
  await page.getByLabel(/Update my Naukri resume/).check();
  await page.getByLabel(/My resume in Rolish/).check();
  await page.waitForTimeout(400);
  await look(page, 'naukri-allow');
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
  await page.getByRole('button', { name: 'Update my Naukri resume now' }).click();
  await expect(page.getByText('Your Naukri resume will be updated')).toBeVisible();
  await look(page, 'try-asked');

  const { task, restore } = await runner('/next', { sites: ['naukri'] });
  expect(task).toBeNull();
  expect(restore.purpose).toBe('try');
  await expect(page.getByText('Rolish is at your Naukri profile now')).toBeVisible({
    timeout: 20_000,
  });
  await runner('/restore/report', { ...shown(restore.resume), state: 'restored' });
  await expect(page.getByText('It worked. Look at your Naukri profile')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/Uploaded on Dec 31, 2026/)).toBeVisible();
  await look(page, 'try-there');
  await page.getByRole('button', { name: 'Put my usual one back' }).click();
  await expect(page.getByText('Your usual one goes back next')).toBeVisible();
  const back = (await runner('/next', { sites: ['naukri'] })).restore;
  expect(back.purpose).toBe('usual');
  await runner('/restore/report', { ...shown(back.resume), state: 'restored' });
  await expect(page.getByText(/Your usual one went back on/)).toBeVisible({ timeout: 20_000 });
  await look(page, 'try-back');
});
