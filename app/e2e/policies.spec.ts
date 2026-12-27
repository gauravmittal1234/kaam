import { expect, test } from '@playwright/test';
import { SITE_URL } from '../playwright.config';
import { expectNoSidewaysScroll } from './helpers';

/** The website asks Google for its fonts. The tests contact nobody. */
test.beforeEach(async ({ context }) => {
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
});

test('the policy pages say that they are drafts, and no page of the website links to them', async ({
  page,
}) => {
  for (const name of ['privacy', 'terms', 'refunds', 'grievance']) {
    await page.goto(`${SITE_URL}/${name}.html`);
    await expect(page.getByRole('note')).toContainText('Draft, not in force');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expectNoSidewaysScroll(page);
  }
  for (const name of ['index', 'hiring', 'pricing', 'start', 'trust']) {
    await page.goto(`${SITE_URL}/${name}.html`);
    await expect(
      page.locator(
        'a[href^="privacy"], a[href^="terms"], a[href^="refunds"], a[href^="grievance"]',
      ),
    ).toHaveCount(0);
  }
});
