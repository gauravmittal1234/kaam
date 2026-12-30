import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './helpers';
import { expect, test } from './test';

/* What only a browser can tell about a web resume: what is seen, at which width, and on paper. */

const pages = new Map<string, string>();
function written(design: string): string {
  const known = pages.get(design);
  if (known) return known;
  const html = execFileSync('npx', ['tsx', 'scripts/e2e-web-resume.ts', design], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, LOG_LEVEL: 'error' },
    encoding: 'utf8',
    timeout: 60_000,
  });
  pages.set(design, html);
  return html;
}
async function opened(
  browser: Browser,
  design: string,
  width: number,
  javaScriptEnabled = true,
): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    reducedMotion: 'reduce',
    javaScriptEnabled,
  });
  const page = await context.newPage();
  await page.setContent(written(design));
  return page;
}

test('on a phone an older job shows its best line, and the others at a press', async ({
  browser,
}) => {
  const page = await opened(browser, 'professional', 390);
  const best = page.locator('.pr-work').getByText('Brought waste down from');
  const other = page.locator('.pr-work').getByText('Wrote the rota for the week');
  await expect(page.locator('.pr-work').getByText('Led a team of')).toBeVisible();
  await expect(best).toBeVisible();
  await expect(other).toBeHidden();
  const more = page.getByRole('button', { name: 'Show all 3 points' }).first();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(other).toBeVisible();
  const fewer = page.getByRole('button', { name: 'Show fewer' });
  await expect(fewer).toHaveAttribute('aria-expanded', 'true');
  await fewer.click();
  await expect(other).toBeHidden();
  await expectNoSidewaysScroll(page);

  // On paper every line is there, whatever was folded.
  await page.emulateMedia({ media: 'print' });
  await expect(other).toBeVisible();
  await expect(page.getByRole('button', { name: /^Show/ }).first()).toBeHidden();
  await expect(page.locator('.pr-opens')).toBeVisible();
  await page.context().close();

  // The same without the script, and on a wide screen.
  for (const [width, hasScript] of [
    [390, false],
    [1440, true],
  ] as const) {
    const whole = await opened(browser, 'professional', width, hasScript);
    await expect(whole.locator('.pr-work').getByText('Wrote the rota for the week')).toBeVisible();
    await expect(whole.getByText('Show all 3 points').first()).toBeHidden();
    await whole.context().close();
  }
});

test('on a phone the best figure stands between the role and the facts', async ({ browser }) => {
  const page = await opened(browser, 'professional', 390);
  const topOf = async (name: string) =>
    (await page.locator(`.pr-first ${name}`).first().boundingBox())!.y;
  expect(await topOf('.pr-figure')).toBeGreaterThan(await topOf('.pr-role'));
  expect(await topOf('.pr-brief')).toBeGreaterThan(await topOf('.pr-by'));
  await expect(page.locator('.pr-figure')).toBeInViewport();
  await page.context().close();
});

test('on a phone Data says the figure before the facts, and the steps begin on the first screen', async ({
  browser,
}) => {
  const page = await opened(browser, 'data', 390);
  const topOf = async (name: string) => (await page.locator(name).first().boundingBox())!.y;
  expect(await topOf('.da-top')).toBeGreaterThan(await topOf('.da-role'));
  expect(await topOf('.da-three')).toBeGreaterThan(await topOf('.da-top'));
  const steps = await page
    .locator('.da-step')
    .evaluateAll((all) => Math.min(...all.map((step) => step.getBoundingClientRect().top)));
  const bar = await page.locator('.wr-dock').boundingBox();
  expect(steps).toBeLessThan(bar!.y);
  await page.context().close();
});

test('a closed job says its best line and opens at a press', async ({ browser }) => {
  const page = await opened(browser, 'creative', 1440);
  const job = page.locator('.cr-job', { hasText: 'Bluebasket' });
  // A resume this short stands open: each is closed here to see both.
  if ((await job.getAttribute('open')) !== null) await job.locator('summary').click();
  await expect(job.locator('.cr-best')).toBeVisible();
  await expect(job.locator('.cr-best')).toHaveText('Brought waste down from 12% to 7%');
  await job.locator('summary').click();
  await expect(job.locator('.cr-best')).toBeHidden();
  await expect(job.getByText('Wrote the rota for the week')).toBeVisible();
  await page.context().close();
});

test('the first screen of Creative holds a result and employers, and nothing overlaps', async ({
  browser,
}) => {
  for (const width of [1440, 1024]) {
    const page = await opened(browser, 'creative', width);
    const name = (await page.locator('.cr-hero h1').boundingBox())!;
    const under = (await page.locator('.cr-under').boundingBox())!;
    const first = (await page.locator('.cr-first').boundingBox())!;
    expect(first.y + first.height).toBeLessThanOrEqual(900);
    expect(first.x).toBeGreaterThan(under.x + under.width - 1);
    expect(name.y + name.height).toBeLessThanOrEqual(under.y + 1);
    // The y of the first line clears the letters under it.
    const line = await page.locator('.cr-hero h1').evaluate((title) => {
      const style = getComputedStyle(title);
      return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
    });
    expect(line).toBeGreaterThan(1.1);
    await expect(page.locator('.cr-first li')).toHaveCount(3);
    await expectNoSidewaysScroll(page);
    await page.context().close();
  }
});

test('the steps of Data are as wide as the job was long, on a phone too', async ({ browser }) => {
  const page = await opened(browser, 'data', 390);
  const widths: Record<string, number> = {};
  for (const company of ['Kestrel Shops', 'Bluebasket', 'Northwind'])
    widths[company] = (await page.locator('.da-step', { hasText: company }).boundingBox())!.width;
  // Four years, three years and one.
  expect(widths['Kestrel Shops']).toBeGreaterThan(widths['Bluebasket']!);
  expect(widths['Bluebasket']).toBeGreaterThan(widths['Northwind']!);
  expect(widths['Northwind']).toBeGreaterThan(150);
  await expect(page.getByText('Latest first.')).toBeVisible();
  await expect(page.getByText('Higher means later.')).toBeHidden();
  await expectNoSidewaysScroll(page);
  await page.context().close();
});
