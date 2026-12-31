import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from './test';
import {
  closePostedRoles,
  expectNoSidewaysScroll,
  openRole,
  signInAsNew,
  isPhone,
} from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

/**
 * Give the signed-in test person the sample profile and preferences, add the made-up
 * sample roles and work out their matches, the way the background job would.
 */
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

const rows = (page: Page) => page.getByTestId('match-row');
/** The role titles in the order shown. Use with `toHaveText([...])`, which waits. */
const titles = (page: Page) => rows(page).getByRole('heading', { level: 2 });
const row = (page: Page, title: string) =>
  rows(page).filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) });

/** What the sample candidate should see, best fit first. The first two are equal: newest first. */
const RANKED = [
  'Senior Product Manager, Checkout',
  'Senior Product Manager, Billing',
  'Group Product Manager, Merchant Growth',
  'Senior Product Manager, Subscriptions',
  'Product Manager, Onboarding',
  'Senior Product Manager, Care Plans',
  'Director of Product',
];

const CHECKOUT = RANKED[0] as string;

/** The four lists: side by side with room, a menu on a phone. */
async function showView(page: Page, name: 'Fits' | 'Outside') {
  if (isPhone(page)) {
    await viewMenu(page).selectOption({ value: name === 'Fits' ? 'fits' : 'outside' });
    return;
  }
  await viewLinks(page)
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click();
}
const viewMenu = (page: Page) => page.getByRole('combobox', { name: 'Which matches to show' });
const viewLinks = (page: Page) => page.getByRole('navigation', { name: 'Which matches to show' });

async function expectInView(page: Page, name: 'Saved' | 'Not for me', count: number) {
  await expect(
    isPhone(page)
      ? viewMenu(page).locator('option', { hasText: name })
      : viewLinks(page).getByRole('link', { name: new RegExp(`^${name}`) }),
  ).toContainText(String(count));
}

/** Every filter is behind one button, in a drawer that stays while the list follows it. */
async function openFilters(page: Page) {
  await page.getByRole('button', { name: /^All filters/ }).click();
  return page.getByRole('dialog', { name: 'All filters' });
}

// This file counts open roles: one left open by a test that stopped halfway must not count.
test.beforeEach(() => closePostedRoles());

test('a candidate sees ranked matches with reasons, filters, saves, dismisses with undo, and opens a role', async ({
  page,
  browser,
  baseURL,
}) => {
  // A long walk through one page: it took 25 to 33 seconds where the checks run.
  test.setTimeout(90_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'matches');
  seedMatchesFor(email);

  // Home gives a short summary and a way in.
  await page.goto('/home');
  // A phone has the list and "See all" for it.
  await expect(page.getByText('7 open roles fit your preferences')).toBeVisible({
    visible: !isPhone(page),
  });
  await expect(
    page.getByRole('list', { name: 'Your best matches' }).getByRole('link').first(),
  ).toHaveText(RANKED[0] as string);
  // The same jobs in the same order as on Jobs.
  await expect(
    page.getByRole('list', { name: 'Your best matches' }).getByRole('heading'),
  ).toHaveText(RANKED.slice(0, 4) as string[]);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'See all', exact: true }).first().click();
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Jobs/ }),
  ).toHaveAttribute('aria-current', 'page');

  // Ranked, with the reasons shown and nothing invented.
  await expect(titles(page)).toHaveText(RANKED as string[]);
  const best = row(page, CHECKOUT);
  // Everything it asks for is there.
  await expect(best.getByTestId('match-score')).toContainText('100');
  await expect(best).toContainText('Tidewater Pay');
  await expect(best).toContainText('Strong fit');
  await expect(best).toContainText('Bengaluru');
  await expect(best).toContainText('5 of your skills');
  // Their profile has "Experiment design": the same skill by another name is no gap.
  await expect(best).not.toContainText('A/B testing');
  await expect(best).toContainText('₹45 to 60 lakh a year');
  // The same role posted for two cities is one row with both places.
  await expect(row(page, RANKED[2] as string)).toContainText('Bengaluru, Pune');
  // No pay stated and one skill in common: the number stays, and in place of a fit word stands
  // that the post says little.
  await expect(row(page, RANKED[2] as string).getByTestId('match-score')).toContainText(
    /85.*Few details/,
  );
  await expect(row(page, RANKED[2] as string)).not.toContainText('Strong fit');
  await expect(best).not.toContainText('Few details');
  await expect(page.getByText('Jobs come from the companies’ own job boards.')).toBeVisible({
    visible: !isPhone(page),
  });
  // One pitch button for the best one, never two: in the job open beside the list. On a phone a
  // card opens the job, and the button is there.
  await expect(page.getByRole('link', { name: `Start pitch for ${RANKED[0]}` })).toHaveCount(
    isPhone(page) ? 0 : 1,
  );
  // The candidate's own minimum pay is never printed on this screen.
  await expect(page.getByText(/42,00,000|4200000/)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Filter by city, then clear.
  let sheet = await openFilters(page);
  // Each choice says how many jobs it leaves, and one that leaves none is not offered.
  await expect(sheet.getByRole('checkbox', { name: /^Pune\s*2/ })).not.toBeChecked();
  await expect(sheet.getByRole('checkbox', { name: /^Mumbai/ })).toHaveCount(0);
  await sheet.getByRole('checkbox', { name: /^Pune/ }).check();
  await sheet.getByRole('button', { name: 'Show 2 jobs' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/matches\?.*\bcity=Pune(&|$)/);
  await expect(titles(page)).toHaveText([RANKED[2], RANKED[4]] as string[]);
  // The count on the tab is of the list as it is now.
  if (isPhone(page)) {
    await expect(viewMenu(page).locator('option:checked')).toHaveText('Fits you (2)');
  } else {
    await expect(viewLinks(page).locator('a[aria-current]')).toHaveText(/^Fits\s*2$/);
  }
  await expectNoSidewaysScroll(page);
  // An address with a filter that nothing fits: what to take off, and the closest jobs.
  await page.goto('/matches?city=Mumbai');
  await expect(page.getByRole('heading', { name: 'Nothing fits these filters' })).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Remove Mumbai: 7 jobs' })).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(rows(page)).toHaveCount(7);

  // Search and sort.
  // Among the filters on a phone, where the one magnifier is that of the top bar.
  if (isPhone(page)) sheet = await openFilters(page);
  const field = isPhone(page)
    ? sheet.getByLabel('Role or company')
    : page.getByLabel('Search roles and companies');
  await field.fill('quillstack');
  await field.press('Enter');
  await expect(page).toHaveURL(/\bq=quillstack(&|$)/);
  if (isPhone(page)) await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveCount(2);
  if (isPhone(page)) {
    sheet = await openFilters(page);
    await sheet.getByRole('radio', { name: 'Newest' }).check();
    await sheet.getByRole('button', { name: /^Show 2/ }).click();
  } else {
    // One choice in a panel of its own applies at the press.
    // Without the short slide: a click tried again while it moves would scroll the page.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: /^Sort/ }).click();
    await page.getByRole('dialog', { name: 'Sort by' }).getByText('Newest').click();
  }
  await expect(page).toHaveURL(/\bsort=newest(&|$)/);
  await expect(titles(page)).toHaveText([RANKED[1], RANKED[4]] as string[]);
  if (isPhone(page)) {
    await page.getByRole('link', { name: 'Clear', exact: true }).click();
  } else {
    // With room the order is said by its own pill, and the words are cleared in their field.
    await expect(page.getByRole('button', { name: /Sort: Newest/ })).toBeVisible();
    await page.getByRole('link', { name: 'Clear the search' }).click();
    await expect(rows(page)).toHaveCount(7);
    await page.goto('/matches');
  }
  await expect(rows(page)).toHaveCount(7);

  // The search in the bar: jobs while typing, by any words of the title and the company.
  await page.getByRole('button', { name: /^Search jobs/ }).click();
  const box = page.getByRole('combobox', { name: /^Search jobs/ });
  await box.fill('quillstack');
  const options = page.getByRole('listbox', { name: 'Results' }).getByRole('option');
  // The two that fit come before the one that does not.
  const found = options.filter({ hasText: /Quillstack/ });
  await expect(found).toHaveCount(3);
  await expect(found.last()).toContainText('Product Designer');
  // A name typed whole stands first, above the search for the words.
  await box.fill(CHECKOUT);
  await expect(options.first()).toHaveText(/^Senior Product Manager, Checkout/);
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Escape');
  // Words that no job has: said plainly, with no other job in their place.
  await page.goto('/matches?q=astronaut');
  await expect(page.getByRole('heading', { name: 'No job for “astronaut”' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'The job' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Clear the search' }).last().click();
  await expect(rows(page)).toHaveCount(7);

  // Save one.
  await best.getByRole('button', { name: `Save ${CHECKOUT}` }).click();
  await expect(best.getByRole('button', { name: `Saved ${CHECKOUT}` })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(best.getByRole('button', { name: `Saved ${CHECKOUT}` })).toBeFocused();
  await expectInView(page, 'Saved', 1);

  // Dismiss one, then take it back.
  if (isPhone(page)) {
    // On a phone that is on the job's own page.
    await openRole(page, RANKED[4] as string);
    await page.getByRole('button', { name: /^More for/ }).click();
    await page.getByRole('button', { name: `Not for me: ${RANKED[4]}` }).click();
    const putBack = page.getByRole('button', { name: `Put back ${RANKED[4]}` });
    await expect(putBack).toBeVisible();
    await page.getByRole('link', { name: 'Jobs for you' }).click();
    await expect(rows(page)).toHaveCount(6);
    await expectInView(page, 'Not for me', 1);
    await page.goBack();
    await putBack.click();
    await expect(page.getByRole('button', { name: /^More for/ })).toBeVisible();
    await expect(putBack).toHaveCount(0);
    await page.getByRole('link', { name: 'Jobs for you' }).click();
    await expect(rows(page)).toHaveCount(7);
  } else {
    await row(page, RANKED[4] as string)
      .getByRole('button', { name: `Not for me: ${RANKED[4]}` })
      .click();
    await expect(rows(page)).toHaveCount(6);
    const undoBar = page.getByRole('status').filter({ hasText: 'to Not for me' });
    await expect(undoBar).toContainText(`Moved “${RANKED[4]}” to Not for me.`);
    await expectInView(page, 'Not for me', 1);
    await undoBar.getByRole('button', { name: 'Undo' }).click();
    await expect(rows(page)).toHaveCount(7);
    await expect(undoBar).toHaveCount(0);
  }
  await expect(titles(page)).toHaveText(RANKED as string[]);
  await expectInView(page, 'Not for me', 0);

  // The saved one is still saved after a reload: it was stored, not just shown.
  await page.reload();
  await expect(
    row(page, CHECKOUT).getByRole('button', { name: `Saved ${CHECKOUT}` }),
  ).toBeVisible();

  // Roles that miss a hard preference are kept apart, not hidden.
  await showView(page, 'Outside');
  await expect(rows(page)).toHaveCount(5);
  await expect(row(page, 'Senior Product Manager, Marketplace')).toContainText(
    'The top of the posted pay range is below your minimum',
  );
  // The nearest group is open; the others are one line until they are wanted.
  await page
    .getByRole('region', { name: /^In other places/ })
    .getByRole('heading')
    .first()
    .click();
  await expect(row(page, 'Senior Product Manager, Risk')).toContainText('In Mumbai');
  // Grouped by what kept each out, with what would bring it in.
  await expect(page.getByRole('region', { name: /^In other places/ })).toContainText('Mumbai');
  await expect(page.getByRole('button', { name: 'Add Mumbai' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Open the best role.
  await showView(page, 'Fits');
  await openRole(page, CHECKOUT);
  // The company's line beside the candidate's own.
  await expect(page.getByTestId('evidence')).toContainText('They need');
  // The match is told once: what else counts waits for a press, at every width.
  await expect(page.getByRole('heading', { name: 'Why it matches' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Also in your favour' })).toBeHidden();
  await page.getByRole('button', { name: 'See all the reasons' }).click();
  await expect(page.getByRole('heading', { name: 'Also in your favour' })).toBeVisible();
  // The posting and the profile both state years, so those are compared and not the level.
  await expect(page.getByText('Asks for 5 years. You have 8.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What’s missing' })).toBeVisible();
  await expect(page.getByText('Nothing we compared is missing.')).toBeVisible();
  // The posting's own pay, exactly as posted.
  await page.getByRole('button', { name: 'More about the pay' }).click();
  await expect(page.getByTestId('pay-card').getByText('₹45 to 60 lakh a year')).toBeVisible();
  await expect(page.getByTestId('pay-card').getByText(/^Posted by the company\./)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pay-card')).toBeHidden();
  // The facts of the job and the company together, with each source named once.
  const facts = page.getByTestId('role-facts');
  if (isPhone(page)) await page.getByRole('button', { name: 'About the company' }).click();
  await expect(facts).toContainText('Fintech');
  const meta = page.getByTestId('role-meta');
  await meta.getByRole('button', { name: 'Where this comes from' }).click();
  await expect(meta.getByText('Sample data. This company is made up.')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(meta).toContainText(/ · Posted /);
  // Said in one line with the facts, each with its own day.
  await expect(meta).toContainText(/First seen by us \d{1,2} \w{3,4}/);
  await expect(meta).toContainText(/Last checked \d{1,2} \w{3,4}/);
  // The description, as text.
  await expect(page.getByTestId('role-description').getByRole('listitem').first()).toHaveText(
    'Decide what the checkout team builds next and why',
  );
  // The AI note is labelled as AI.
  await expect(page.getByTestId('ai-note')).toContainText('Written by AI');
  // The original posting opens in a new tab and cannot reach back into this one.
  const more = page.getByRole('button', { name: /^More for/ });
  const apply = page.getByRole('link', { name: /View original posting/ });
  await expect(apply).toBeHidden();
  await more.press('Enter');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('apply-host')).toHaveText('Opens jobs.tidewater.example');
  await expectNoSidewaysScroll(page);
  const panel = await page.getByTestId('apply-host').boundingBox();
  expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );
  await expect(apply).toHaveAttribute('href', 'https://jobs.tidewater.example/spm-checkout');
  await expect(apply).toHaveAttribute('target', '_blank');
  await expect(apply).toHaveAttribute('rel', /noopener/);
  // The keyboard goes into it, and Escape closes it and goes back to the button.
  await page.keyboard.press('Tab');
  await expect(apply).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(apply).toBeHidden();
  await expect(more).toBeFocused();
  // Phase 3: a pitch can be started from the role. (Until Phase 3 this asserted it could not.)
  await expect(page.getByRole('link', { name: `Start pitch for ${CHECKOUT}` })).toBeVisible();
  await expect(page.getByText(/42,00,000|4200000/)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // A role whose posting states no pay says so plainly, and shows its second posting.
  await page.getByRole('link', { name: 'Jobs for you' }).click();
  await openRole(page, RANKED[2] as string);
  await page.getByRole('button', { name: 'More about the pay' }).click();
  await expect(page.getByTestId('pay-card').getByText('Not stated')).toBeVisible();
  await expect(page.getByText(/^We never estimate pay\./)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pay-card')).toBeHidden();
  await expect(page.getByRole('link', { name: /^Pune, India/ })).toHaveAttribute(
    'href',
    'https://jobs.tidewater.example/gpm-growth-pune',
  );

  // Dismissing from the role screen can be undone there too.
  await page.getByRole('button', { name: /^More for/ }).click();
  await page.getByRole('button', { name: `Not for me: ${RANKED[2]}` }).click();
  await expect(page.getByRole('button', { name: `Put back ${RANKED[2]}` })).toBeVisible();
  await page
    .getByRole('status')
    .filter({ hasText: 'to Not for me' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(page.getByRole('button', { name: `Save ${RANKED[2]}` })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a candidate without a confirmed profile is told why there are no matches', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAsNew(page, browser, baseURL as string, 'nomatches');
  await page.goto('/matches');
  await expect(
    page.getByRole('heading', { name: "Your profile isn't confirmed yet" }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add your resume' })).toHaveAttribute(
    'href',
    '/onboarding',
  );
  await expect(rows(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  for (const address of ['/matches/abc', '/matches/99999999999']) {
    await page.goto(address);
    await expect(
      page.getByRole('heading', { level: 1, name: 'This job was not found' }),
    ).toBeVisible();
  }
});

test('the matches screens send a signed-out visitor to sign-in', async ({ request }) => {
  // The address of one job is remembered by its number, whether or not there is such a job.
  for (const [address, leadsTo] of [
    ['/matches', '/sign-in'],
    ['/matches/100', '/sign-in?job=100'],
  ] as const) {
    const response = await request.get(address, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const { pathname, search } = new URL(response.headers()['location']!, 'http://rolish.test');
    expect(`${pathname}${search}`).toBe(leadsTo);
  }
});

test('with nothing that fits, the jobs that come close are there with one press to add their city', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'close');
  seedMatchesFor(email);
  await page.goto('/preferences');
  await page.getByRole('button', { name: /^Places/ }).click();
  await page.getByRole('button', { name: 'Remove location Bengaluru' }).click();
  await page.getByRole('button', { name: 'Remove location Pune' }).click();
  const remote = page.getByRole('checkbox', { name: 'Open to remote roles' });
  if (await remote.isChecked()) await remote.uncheck();
  // Typed and not added: saving takes it.
  await page.getByLabel('Where', { exact: true }).fill('Kochi');
  await page
    .getByRole('button', { name: isPhone(page) ? 'Save' : 'Save preferences', exact: true })
    .click();
  // Saving goes on to the jobs. They change by themselves, with no reload.
  await expect(page).toHaveURL(/\/matches/);
  await expect(
    isPhone(page)
      ? page.getByText(/ in Kochi/).filter({ visible: true })
      : page.getByRole('button', { name: /^Looking for:.*Kochi/ }),
  ).toBeVisible();
  await expect(page.getByTestId('close-jobs').getByTestId('match-row')).toHaveCount(3, {
    timeout: 20_000,
  });
  await expect(page.getByTestId('jobs-updating')).toHaveCount(0);
  await page.goto('/preferences');
  await expect(page.getByRole('button', { name: /^Places/ })).toContainText('Kochi');

  const close = page.getByTestId('close-jobs');
  for (const path of ['/home', '/matches']) {
    await expect(async () => {
      await page.goto(path);
      await expect(close.getByTestId('match-row')).toHaveCount(3, { timeout: 2_000 });
    }).toPass({ timeout: 40_000 });
    await expect(close.getByRole('link', { name: 'See what they miss' })).toHaveAttribute(
      'href',
      '/matches?view=outside',
    );
    await expectNoSidewaysScroll(page);
  }
  await close
    .getByRole('button', { name: /^Add (Bengaluru|Pune)$/ })
    .first()
    .click();
  await expect(async () => {
    await page.goto('/matches');
    await expect(close).toHaveCount(0, { timeout: 2_000 });
    expect(await rows(page).count()).toBeGreaterThan(0);
  }).toPass({ timeout: 40_000 });
});

test('the job beside the list scrolls as one page, with one row that stays', async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(isPhone(page), 'A phone opens the job on a page of its own.');
  await page.setViewportSize({ width: 1440, height: 700 });
  const email = await signInAsNew(page, browser, baseURL as string, 'scroll');
  seedMatchesFor(email);
  await page.goto('/matches');
  const pane = page.getByRole('complementary', { name: 'The job' });
  const head = pane.getByRole('heading', { level: 2, name: CHECKOUT });
  await expect(head).toBeVisible();
  await expect(pane.getByTestId('slim-head')).toHaveCount(0);
  await pane.hover();
  // The title of the page and the filters go away first, though the pointer is over the job.
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  expect(await pane.evaluate((part) => part.scrollTop)).toBe(0);
  // Then the job itself moves, its own head too.
  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect(pane.getByTestId('slim-head')).toContainText(CHECKOUT, { timeout: 500 });
  }).toPass();
  await expect(head).not.toBeInViewport();
  expect((await pane.getByTestId('slim-head').boundingBox())?.height).toBeLessThanOrEqual(60);
  // And back up to where it began.
  await expect(async () => {
    await page.mouse.wheel(0, -200);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }).toPass({ intervals: [250] });
  await expect(pane.getByTestId('slim-head')).toHaveCount(0);
});
