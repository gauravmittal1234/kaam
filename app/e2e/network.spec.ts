import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from './test';
import { expectNoSidewaysScroll, isPhone, openMore, openRole, signInAsNew } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');
const FIXTURES = path.resolve(APP_DIR, 'src/test/fixtures');
const SAMPLE_ROLE = 'Senior Product Manager, Checkout';

/** The sample profile, the made-up sample roles and this person's matches. */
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

/** The same file with six more made-up people in it: enough for a search and filters. */
const withMorePeople = (file: string): string =>
  [
    file.trimEnd(),
    ...['Asa', 'Bela', 'Chet', 'Dina', 'Esha', 'Firoz'].map(
      (name) =>
        `${name},Example,https://www.linkedin.com/in/${name.toLowerCase()}-example-fictional,,Fernhill Labs (fictional),Analyst,05 May 2022`,
    ),
    '',
  ].join('\n');

async function upload(page: Page, file: string): Promise<void> {
  await page.getByTestId('connections-file').setInputFiles(path.join(FIXTURES, file));
  await page.getByTestId('upload-connections').click();
  // The result has to stay once the page shows the connections, not flash by before it.
  if (!isPhone(page)) await expect(page.getByTestId('network-total')).toBeVisible();
  await expect(page.getByTestId('upload-summary')).toContainText('Read');
}

test.describe('Network: connections from the candidate’s own LinkedIn export', () => {
  test('an older export is grouped by company, shows who you know on a role, and hands off to LinkedIn', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    // Nothing may reach LinkedIn: the new tab is recorded, not opened.
    await page.addInitScript(() => {
      const opened: string[] = [];
      (window as unknown as { __opened: string[] }).__opened = opened;
      window.open = (url?: string | URL) => {
        opened.push(String(url));
        return null;
      };
    });
    const email = await signInAsNew(page, browser, baseURL!, 'network');
    seedMatches(email);

    await page.goto('/network');
    await expect(page.getByRole('heading', { level: 1, name: 'Network' })).toBeVisible();
    // The plain steps for asking LinkedIn for the file, and what Rolish never does.
    await expect(page.getByTestId('export-guide')).toContainText('Download larger data archive');
    await expect(
      page.getByText('Rolish never signs in to LinkedIn, and never reads'),
    ).toBeVisible();
    // Nobody can install the side panel yet, so nothing here leads to it.
    await expect(page.locator('main a[href="/network/side-panel"]')).toHaveCount(0);
    await expectNoSidewaysScroll(page);

    await upload(page, 'connections-old-format.csv');
    await expect(page.getByTestId('network-total')).toHaveText('6');
    await expect(page.getByTestId('connection-row')).toHaveCount(6);
    // Six people are read at a glance: no search and no filters yet.
    const search = page.getByLabel('Search by name');
    await expect(search).toHaveCount(0);
    await openMore(page, 'More about your network');
    await page.getByRole('button', { name: 'Your file and privacy' }).click();
    const file = readFileSync(path.join(FIXTURES, 'connections-old-format.csv'), 'utf8');
    await page.getByTestId('connections-file').setInputFiles({
      name: 'Connections.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(withMorePeople(file)),
    });
    await page.getByTestId('upload-connections').click();
    await expect(page.getByTestId('network-total')).toHaveText('12');
    await page.goto('/network');
    await expect(page.getByTestId('connection-row')).toHaveCount(12);
    await expect(search).toBeVisible();

    // Grouped by company: the company filter counts people per company. On a phone the filters
    // are behind one button beside the search.
    if (isPhone(page)) await page.getByRole('button', { name: /^Filters/ }).click();
    const company = page.getByLabel('Company', { exact: true }).filter({ visible: true });
    await expect(
      company.locator('option', { hasText: 'Tidewater Pay (fictional) (2)' }),
    ).toHaveCount(1);
    await company.selectOption({ label: 'Tidewater Pay (fictional) (2)' });
    await expect(page.getByTestId('connection-row')).toHaveCount(2);
    await expect(page.getByTestId('connection-row').first()).toContainText(
      'Tidewater Pay (fictional)',
    );
    // A cell that began with "=" is shown as plain text and runs nothing.
    await company.selectOption({ label: 'All companies' });
    if (isPhone(page)) await page.getByRole('button', { name: 'Show 12 people' }).click();
    await expect(page.getByTestId('connection-row').filter({ hasText: '=HYPERLINK(' })).toHaveCount(
      1,
    );
    // The email address in the file was dropped, not stored or shown.
    await expect(page.locator('body')).not.toContainText('dev.malhotra@example.org');
    await expectNoSidewaysScroll(page);

    // Search by name goes through an action, never the address bar.
    await search.fill('Farah');
    await expect(page.getByTestId('connection-row')).toHaveCount(1);
    expect(page.url()).not.toContain('Farah');

    // First on the screen: people at companies with a job that fits.
    const hiring = page.getByTestId('known-hiring');
    await expect(hiring).toContainText('Tidewater Pay (fictional)');
    await expect(hiring).toContainText('Farah Qureshi');

    // On a role at that company: "You know 2 people at this company".
    await page.goto('/matches');
    await openRole(page, SAMPLE_ROLE);
    const known = page.getByTestId('known-people');
    await expect(known.getByRole('heading')).toHaveText('You know 2 people at this company');
    await expect(known.getByTestId('known-person')).toHaveCount(2);
    await expectNoSidewaysScroll(page);

    // Write a note: Rolish drafts it, copies it and opens the profile. It sends nothing.
    const farah = known.getByTestId('known-person').filter({ hasText: 'Farah Qureshi' });
    await farah.getByRole('button', { name: /Write a note/ }).click();
    const note = farah.getByTestId('connection-note');
    await expect(note.getByRole('textbox')).toHaveValue(/Hi Farah/);
    await note.getByRole('button', { name: 'Referral' }).click();
    await expect(note.getByRole('textbox')).toHaveValue(new RegExp(SAMPLE_ROLE));
    await note.getByTestId('copy-open-linkedin').click();
    await expect(note.getByRole('status')).toContainText('send it yourself');
    const opened = await page.evaluate(
      () => (window as unknown as { __opened: string[] }).__opened,
    );
    expect(opened).toEqual(['https://www.linkedin.com/in/farah-qureshi-fictional']);

    // Only the fact that LinkedIn was opened is remembered.
    await expect(async () => {
      await page.goto('/network');
      await expect(
        page.getByTestId('connection-row').filter({ hasText: 'Farah Qureshi' }),
      ).toContainText('You opened LinkedIn on', { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
  });

  test('a newer export has no companies: the screen says so and the candidate sets them by hand', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await signInAsNew(page, browser, baseURL!, 'network-new');
    await page.goto('/network');
    await upload(page, 'connections-new-format.csv');
    await expect(page.getByTestId('network-total')).toHaveText('3');
    await expect(page.getByTestId('company-missing')).toContainText(
      'does not say where these people work',
    );
    await expect(page.getByTestId('connection-row').first()).toContainText(
      'Company and job title not known',
    );
    await expectNoSidewaysScroll(page);
    // Nor on the narrowest phones: the file control must shrink with the card.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: size.height });
    await expectNoSidewaysScroll(page);
    await page.setViewportSize(size);

    // One at a time.
    const tara = page.getByTestId('connection-row').filter({ hasText: 'Tara Menon' });
    // On a phone the row has one press, and Edit is in the sheet it opens.
    if (isPhone(page)) await tara.getByRole('button', { name: /^Write a note/ }).click();
    const sheet = isPhone(page) ? page.getByRole('dialog') : tara;
    await sheet.getByRole('button', { name: /^Edit/ }).click();
    await sheet.getByLabel('Where Tara works').fill('Fernhill Labs (fictional)');
    await sheet.getByRole('button', { name: 'Save company' }).click();
    await expect(tara).toContainText('Fernhill Labs (fictional)');
    await expect(tara).toContainText('Company set by you');

    // Several at once.
    await page.getByRole('button', { name: 'Select several' }).click();
    await page.getByLabel('Select Farah Qureshi').check();
    await page.getByLabel('Select Dev Malhotra').check();
    const bulk = page.getByTestId('bulk-company');
    await bulk.getByLabel('Company for the 2 selected').fill('Tidewater Pay (fictional)');
    await bulk.getByRole('button', { name: 'Set company' }).click();
    await expect(
      page.getByTestId('connection-row').filter({ hasText: 'Tidewater Pay (fictional)' }),
    ).toHaveCount(2);
    await expect(page.getByTestId('company-missing')).toHaveCount(0);

    // Deleting everything is real.
    await openMore(page, 'More about your network');
    await page.getByRole('button', { name: 'Your file and privacy' }).click();
    await page.getByRole('button', { name: 'Delete all connections' }).click();
    await page.getByRole('button', { name: 'Yes, delete all' }).click();
    await expect(page.getByTestId('export-guide')).toBeVisible();
    await expect(page.getByTestId('connection-row')).toHaveCount(0);
    await expect(page.getByTestId('network-total')).toHaveCount(0);
    await expect(page.getByTestId('upload-summary')).toBeHidden();
  });

  test('a file that is not a connections export is refused in plain words', async ({
    page,
    browser,
    baseURL,
  }) => {
    await signInAsNew(page, browser, baseURL!, 'network-bad');
    await page.goto('/network');
    await page.getByTestId('connections-file').setInputFiles({
      name: 'Connections.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('PK\u0003\u0004 this is a zip, not a csv'),
    });
    await page.getByTestId('upload-connections').click();
    await expect(page.getByRole('alert').filter({ hasText: /zip|CSV/i })).toBeVisible();
  });
});
