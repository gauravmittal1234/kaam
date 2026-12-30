import { expect, test, type Page } from './test';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  readSignInCode,
  seedMatches,
  signInAsNew,
  nextPart,
  isPhone,
} from './helpers';

/** What a newcomer is shown: the path to the first win, and one tip at a time. */

/** A tip comes with its page. Long enough to be sure that none does. */
async function expectNoTip(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('tip')).toHaveCount(0);
}

test('a new candidate is shown one step at a time, and only the records tick them', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'guide');
  const guide = page.getByTestId('get-started');
  const count = page.getByTestId('path-count');
  const open = page.getByTestId('next-steps');
  await expect(count).toHaveText('0 of 6 done');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start with your resume');
  await expect(guide.getByRole('link')).toHaveText(['Add your resume']);
  // Before Home has anything else there is nothing to go back to.
  await expect(guide.getByRole('button')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  seedMatches(email);
  await page.reload();
  await expect(count).toHaveText('2 of 6 done');
  await expect(open).toContainText('Pitch your best match');
  await expect(open.getByRole('link', { name: /^Start pitch/ })).toBeVisible();
  // Opening a step is not doing it, and a step that waits for another cannot be opened.
  await expect(page.getByTestId('path-send').getByRole('button')).toHaveCount(0);
  await page.getByTestId('path-goal').getByRole('button').click();
  await expect(open).toContainText('Set your weekly goal');
  await expect(count).toHaveText('2 of 6 done');
  await open.getByRole('radio', { name: /^5/ }).check();
  await open.getByRole('button', { name: 'Set my goal' }).click();
  await expect(count).toHaveText('3 of 6 done');
  await expect(open).toContainText('Pitch your best match');
  await expectNoSidewaysScroll(page);

  // Put away, it stays away, and can be brought back.
  await guide.getByRole('button', { name: 'Hide Get started' }).click();
  await expect(guide).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'press your picture, then Help' }),
  ).toBeVisible();
  await page.reload();
  await expect(open).toContainText('Pitch your best match');
  await expect(guide).toHaveCount(0);
  await page.goto('/how-it-works');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How Rolish works');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Bring back Get started' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(count).toHaveText('3 of 6 done');
});

test('a tip shows once beside its control, never in the way, and comes back only when asked', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  seedMatches(await signInAsNew(page, browser, baseURL as string, 'tips'));
  await page.goto('/matches');
  const first = page.getByTestId('match-row').getByRole('link').first();
  const job = (await first.getAttribute('href')) as string;
  // While a page streams in, its HTML can hold a second copy that nobody sees.
  const tip = page.getByTestId('tip').filter({ visible: true });

  if (isPhone(page)) {
    // A phone has no room beside a control: no tip shows on any of these pages, none is offered.
    for (const path of [job, '/matches', '/progress']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await expect(tip).toHaveCount(0);
    }
    await page.goto('/how-it-works');
    await expect(page.getByRole('link', { name: 'Take the tour' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show tips again' })).toBeHidden();
    return;
  }

  await page.goto(job);
  await expect(tip).toHaveCount(1);
  await expect(tip).toContainText('Like this job? Write a pitch');
  const start = page.getByRole('link', { name: /^Start pitch/ }).filter({ visible: true });
  const [control, bubble] = [await start.boundingBox(), await tip.boundingBox()];
  // It has a line of its own above or below what it is about, and lies over nothing.
  expect(
    bubble!.y >= control!.y + control!.height || bubble!.y + bubble!.height <= control!.y,
  ).toBe(true);
  expect(await tip.evaluate((node) => getComputedStyle(node).position)).toBe('static');
  expect(bubble!.x).toBeGreaterThanOrEqual(0);
  expect(bubble!.x + bubble!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expectNoSidewaysScroll(page);
  // The keyboard was left where it was.
  expect(await tip.evaluate((node) => node.contains(document.activeElement))).toBe(false);
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  await tip.getByRole('button', { name: 'Got it' }).click();
  await expect(tip).toHaveCount(0);
  await saved;
  await page.reload();
  await expectNoTip(page);

  // Asked for again it is back, and Escape closes it as well.
  await page.goto('/how-it-works');
  await page.getByRole('button', { name: 'Show tips again' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tips will show again' })).toBeVisible();
  await page.goto(job);
  // Before the page has started, a press reaches nothing.
  await expect(tip).toHaveAttribute('data-live');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);

  // Another page has its own. Using the control closes it, and the press does what it always does.
  await page.goto('/matches');
  await expect(tip).toContainText('Best fits come first');
  await expect(tip).toHaveAttribute('data-live');
  await page.getByTestId('match-row').nth(1).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/matches(\?.*role=|\/)\d+/);
  await expect(tip).toHaveCount(0);

  // The plan has one next step of its own, and no tip beside it.
  await page.goto('/progress');
  await expect(page.locator('input[type="range"]').first()).toBeVisible();
  await expectNoTip(page);
});

test('a new hiring manager is shown the way from the work email to a team', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  await signInAsNew(page, browser, baseURL as string, 'guide-hiring', 'hiring');
  const steps = page.getByRole('list', { name: 'Get started' });
  await expect(steps.locator('[aria-current="step"]')).toContainText('Your company');
  await expectNoSidewaysScroll(page);

  await page.goto('/hiring/applicants');
  await expect(page.getByRole('heading', { name: 'Set up your hiring account' })).toBeVisible();

  const id = Date.now();
  const work = fictionalEmail('meera').replace('example.test', `guide${id}.example`);
  await page.goto('/hiring/verify');
  // The address they signed in with would do. This test checks another one with a code.
  await page.getByRole('button', { name: 'Use a different work email' }).click();
  const form = page.getByTestId('verify-form');
  await form.getByLabel('Your name').fill('Meera Example');
  await form.getByLabel('Your job title').fill('Head of Product');
  await form.getByLabel('Work email').fill(work);
  await form.getByRole('button', { name: 'Send code' }).click();
  await form.getByLabel('Company name').fill(`Guide ${id} (fictional)`);
  await form.getByRole('button', { name: 'Add company and send code' }).click();
  const code = page.getByTestId('code-form');
  await expect(code).toContainText(work);
  await code
    .getByLabel('Code from the email')
    .fill(await readSignInCode(browser, baseURL as string, work));
  await code.getByRole('button', { name: 'Check my work email' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/new$/);

  // With no role there is nobody to see, so the way starts one step before.
  await page.goto('/hiring/applicants');
  await expect(page.getByRole('main').getByRole('link', { name: 'Post a role' })).toBeVisible();
  await page.goto('/hiring');
  const count = page.getByTestId('path-count');
  const open = page.getByTestId('next-steps');
  await expect(count).toHaveText('1 of 5 done');
  await open.getByRole('link', { name: 'Post a role' }).click();
  const role = page.getByTestId('role-form');
  await role.getByLabel('Role title').fill('Senior Product Manager, Guide');
  await nextPart(page);
  await role.getByLabel('Where the work happens').selectOption('onsite');
  await role.getByLabel('Location').fill('Bengaluru');
  await nextPart(page);
  await nextPart(page);
  await role
    .getByLabel('Description')
    .fill('Run our payments ledger. Own the roadmap and talk to customers each week.');
  await nextPart(page);
  await role.getByRole('button', { name: 'Post role' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/);
  // First that it is posted and why nobody can apply yet; the tip is for the next visit.
  await expect(page.getByTestId('role-posted')).toContainText('Rolish is checking your company');
  await page.goto(new URL(page.url()).pathname);
  await expect(page.getByTestId('tip')).toContainText('You can change it any time');

  await page.goto('/hiring');
  await expect(count).toHaveText('2 of 5 done');
  await expect(open).toContainText('Bring in a teammate');
  await expectNoSidewaysScroll(page);
  await open.getByRole('button', { name: 'I hire alone' }).click();
  // Nothing is left for them to do, and a skipped step is not counted as done.
  await expect(open).toContainText('Rolish is checking your company');
  await expect(count).toHaveText('2 of 5 done');
});
