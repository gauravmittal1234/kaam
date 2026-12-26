import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { closePostedRoles, expectNoSidewaysScroll, signInAsNew } from './helpers';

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

/** What the sample candidate should see, best fit first. */
const RANKED = [
  'Senior Product Manager, Checkout',
  'Senior Product Manager, Billing',
  'Group Product Manager, Merchant Growth',
  'Senior Product Manager, Subscriptions',
  'Product Manager, Onboarding',
  'Senior Product Manager, Care Plans',
  'Director of Product',
];

// This file counts open roles: one left open by a test that stopped halfway must not count.
test.beforeEach(() => closePostedRoles());

test('a candidate sees ranked matches with reasons, filters, saves, dismisses with undo, and opens a role', async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await signInAsNew(page, browser, baseURL as string, 'matches');
  seedMatchesFor(email);

  // Home gives a short summary and a way in.
  await page.goto('/home');
  await expect(page.getByText('7 open roles fit your preferences')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Your best matches' }).getByRole('link').first(),
  ).toHaveText(RANKED[0] as string);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'See all matches' }).click();
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Matches' }),
  ).toHaveAttribute('aria-current', 'page');

  // Ranked, with the reasons shown and nothing invented.
  await expect(titles(page)).toHaveText(RANKED as string[]);
  const best = row(page, RANKED[0] as string);
  await expect(best.getByTestId('match-score')).toContainText('100');
  await expect(best).toContainText('Tidewater Pay (fictional) · Bengaluru · Series B');
  await expect(best).toContainText(
    'The title is close to “Senior Product Manager”, a role you asked for.',
  );
  await expect(best).toContainText('Mentions 5 of your skills');
  // The same role posted for two cities is one row with both places.
  await expect(row(page, RANKED[2] as string)).toContainText('Bengaluru, Pune');
  await expect(
    page.getByText('These are sample roles: no company job board has been read yet.'),
  ).toBeVisible();
  // Phase 3: each match offers a pitch. (Until Phase 3 this asserted there was no such thing.)
  await expect(best.getByRole('button', { name: `Start pitch for ${RANKED[0]}` })).toBeVisible();
  // The candidate's own minimum pay is never printed on this screen.
  await expect(page.getByText(/42,00,000|4200000/)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Filter by city, then clear.
  await page.getByText('Filters', { exact: true }).click();
  await page.getByLabel('City').selectOption('Pune');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/\/matches\?.*\bcity=Pune(&|$)/);
  await expect(titles(page)).toHaveText([RANKED[2], RANKED[4]] as string[]);
  await expectNoSidewaysScroll(page);
  await page.getByLabel('City').selectOption('Mumbai');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing fits these filters' })).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(rows(page)).toHaveCount(7);

  // Search and sort.
  await page.getByLabel('Search roles and companies').fill('quillstack');
  await page.getByLabel('Sort by').selectOption('newest');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(titles(page)).toHaveText([RANKED[1], RANKED[4]] as string[]);
  await page.getByRole('link', { name: 'Clear', exact: true }).click();
  await expect(rows(page)).toHaveCount(7);

  // Save one.
  await best.getByRole('button', { name: `Save ${RANKED[0]}` }).click();
  await expect(best.getByRole('button', { name: `Saved ${RANKED[0]}` })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const views = page.getByRole('navigation', { name: 'Which matches to show' });
  await expect(views.getByRole('link', { name: /^Saved/ })).toContainText('1');

  // Dismiss one, then take it back.
  await row(page, RANKED[4] as string)
    .getByRole('button', { name: `Dismiss ${RANKED[4]}` })
    .click();
  await expect(rows(page)).toHaveCount(6);
  const undoBar = page.getByRole('status').filter({ hasText: 'Dismissed' });
  await expect(undoBar).toContainText(`Dismissed “${RANKED[4]}”`);
  await expect(views.getByRole('link', { name: /^Dismissed/ })).toContainText('1');
  await undoBar.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(7);
  await expect(undoBar).toHaveCount(0);
  await expect(titles(page)).toHaveText(RANKED as string[]);
  await expect(views.getByRole('link', { name: /^Dismissed/ })).toContainText('0');

  // The saved one is still saved after a reload: it was stored, not just shown.
  await page.reload();
  await expect(
    row(page, RANKED[0] as string).getByRole('button', { name: `Saved ${RANKED[0]}` }),
  ).toBeVisible();

  // Roles that miss a hard preference are kept apart, not hidden.
  await views.getByRole('link', { name: /^Outside your preferences/ }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(row(page, 'Senior Product Manager, Marketplace')).toContainText(
    'The top of the posted pay range is below your minimum.',
  );
  await expect(row(page, 'Senior Product Manager, Risk')).toContainText(
    'In Mumbai. You asked for Bengaluru, Pune.',
  );
  await expectNoSidewaysScroll(page);

  // Open the best role.
  await views.getByRole('link', { name: /^Fit your preferences/ }).click();
  await row(page, RANKED[0] as string)
    .getByRole('link', { name: RANKED[0] })
    .click();
  await expect(page).toHaveURL(/\/matches\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: RANKED[0] })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Why it matches' })).toBeVisible();
  await expect(page.getByText('Senior level, the same as a role you asked for.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What’s missing' })).toBeVisible();
  await expect(
    page.getByText('The posting mentions A/B testing, which is not in your profile.'),
  ).toBeVisible();
  // The posting's own pay, exactly as posted.
  await expect(page.getByText('₹45,00,000 to ₹60,00,000 a year')).toBeVisible();
  await expect(page.getByText('As stated in the company’s posting.')).toBeVisible();
  // Company facts, each with where it came from.
  await expect(
    page.getByRole('heading', { name: 'About Tidewater Pay (fictional)' }),
  ).toBeVisible();
  await expect(
    page.getByText('Source: Sample data. This company is made up.').first(),
  ).toBeVisible();
  // Dates.
  await expect(page.getByText('Posted', { exact: true })).toBeVisible();
  await expect(page.getByText('Last checked', { exact: true })).toBeVisible();
  // The description, as text.
  await expect(page.getByTestId('role-description').getByRole('listitem').first()).toHaveText(
    'Decide what the checkout team builds next and why',
  );
  // The AI note is labelled as AI.
  await expect(page.getByTestId('ai-note')).toContainText('Written by AI');
  // The original posting opens in a new tab and cannot reach back into this one.
  const apply = page.getByRole('link', { name: /View original posting/ });
  await expect(apply).toHaveAttribute('href', 'https://jobs.tidewater.example/spm-checkout');
  await expect(apply).toHaveAttribute('target', '_blank');
  await expect(apply).toHaveAttribute('rel', /noopener/);
  // Phase 3: a pitch can be started from the role. (Until Phase 3 this asserted it could not.)
  await expect(page.getByRole('button', { name: `Start pitch for ${RANKED[0]}` })).toBeVisible();
  await expect(page.getByText(/42,00,000|4200000/)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // A role whose posting states no pay says so plainly, and shows its second posting.
  await page.getByRole('link', { name: '← All matches' }).click();
  await row(page, RANKED[2] as string)
    .getByRole('link', { name: RANKED[2] })
    .click();
  await expect(page.getByText('The posting gives no pay range.')).toBeVisible();
  await expect(page.getByText('We do not estimate pay.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Pune, India/ })).toHaveAttribute(
    'href',
    'https://jobs.tidewater.example/gpm-growth-pune',
  );

  // Dismissing from the role screen can be undone there too.
  await page.getByRole('button', { name: `Dismiss ${RANKED[2]}` }).click();
  await expect(page.getByRole('button', { name: `Put back ${RANKED[2]}` })).toBeVisible();
  await page
    .getByRole('status')
    .filter({ hasText: 'Dismissed' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(page.getByRole('button', { name: `Dismiss ${RANKED[2]}` })).toBeVisible();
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
  await expect(page.getByRole('link', { name: 'Set up your profile' })).toHaveAttribute(
    'href',
    '/onboarding',
  );
  await expect(rows(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // A role exists (id 100 is the first one ever stored), but not in this person's matches.
  for (const address of ['/matches/100', '/matches/abc', '/matches/99999999999']) {
    await page.goto(address);
    await expect(
      page.getByRole('heading', { name: "This role isn't in your matches" }),
    ).toBeVisible();
  }
});

test('the matches screens send a signed-out visitor to sign-in', async ({ request }) => {
  for (const address of ['/matches', '/matches/100']) {
    const response = await request.get(address, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers()['location']).toMatch(/\/sign-in$/);
  }
});
