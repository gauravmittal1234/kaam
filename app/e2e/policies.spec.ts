import { expect, test } from '@playwright/test';
import { SITE_URL } from '../playwright.config';
import { expectNoSidewaysScroll } from './helpers';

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

test('no page of the website asks anyone else for anything', async ({ page }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const { origin, protocol } = new URL(request.url());
    if (protocol !== 'data:' && origin !== SITE_URL) elsewhere.push(request.url());
  });
  for (const name of ['index', 'hiring', 'insiders', 'pricing', 'start', 'trust', 'leave', '404']) {
    await page.goto(`${SITE_URL}/${name}.html`, { waitUntil: 'networkidle' });
  }
  expect(elsewhere).toEqual([]);
});
