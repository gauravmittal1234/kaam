import { expect, test, type Page } from './test';
import {
  expectNoSidewaysScroll,
  fictionalEmail,
  readSignInCode,
  requestCode,
  seedMatches,
  signInAsNew,
} from './helpers';

/** The guided tour, as somebody meets it: offered once, over the real app, and never in the way. */

async function signInToTour(
  page: Page,
  read: (email: string) => Promise<string>,
  kind: 'candidate' | 'hiring',
): Promise<string> {
  const email = fictionalEmail(`tour-${kind}`);
  await requestCode(page, email, kind);
  await page.getByLabel('Code').fill(await read(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(kind === 'candidate' ? /\/home$/ : /\/hiring$/);
  return email;
}

const tourOf = (page: Page) => page.getByTestId('tour');

/** The card is whole on the screen, clear of the bar at the foot and of what is lit. */
async function expectWellPlaced(page: Page): Promise<void> {
  // The glide is over once two looks agree.
  const look = () =>
    tourOf(page).evaluate((layer) => {
      const card = layer.querySelector('h2')!.closest('div[class*="card"]')!;
      const light = layer.querySelector('div[class*="light"]')!;
      const box = ({ left, top, right, bottom }: DOMRect) =>
        [left, top, right, bottom].map(Math.round) as [number, number, number, number];
      return {
        card: box(card.getBoundingClientRect()),
        light: box(light.getBoundingClientRect()),
        isGliding: layer.hasAttribute('data-glide'),
        isDocked: layer.hasAttribute('data-docked'),
      };
    });
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await look();
        const isSame = JSON.stringify(now) === last;
        last = JSON.stringify(now);
        return isSame && !now.isGliding;
      },
      { intervals: [150] },
    )
    .toBe(true);
  const { card, light, isDocked } = await look();
  const { width, height } = page.viewportSize()!;
  expect(card[0]).toBeGreaterThanOrEqual(0);
  expect(card[1]).toBeGreaterThanOrEqual(0);
  expect(card[2]).toBeLessThanOrEqual(width);
  expect(card[3]).toBeLessThanOrEqual(height);
  expect(light[2] - light[0], 'something is lit').toBeGreaterThan(20);
  if (isDocked) {
    const isApart = light[3] <= card[1] + 1 || light[1] >= card[3] - 1;
    expect(isApart, 'the lit thing is clear of the card').toBe(true);
  }
  await expectNoSidewaysScroll(page);
}

/** Through every stop with the keyboard alone. Returns their names. */
async function walk(page: Page, count: number): Promise<string[]> {
  const tour = tourOf(page);
  const seen: string[] = [];
  for (let at = 1; at <= count; at += 1) {
    await expect(tour.getByText(`${at} of ${count}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(tour.getByRole('button', { name: 'Next' })).toBeFocused();
    await expect(page.getByTestId('tip')).toHaveCount(0);
    await expectWellPlaced(page);
    seen.push((await tour.getAttribute('data-stop'))!);
    await page.keyboard.press('Enter');
  }
  await expect(tour).toHaveAttribute('data-stop', 'next-step', { timeout: 30_000 });
  return seen;
}

test('a new candidate is offered the tour, walks it, and ends at their first step', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await signInToTour(page, (email) => readSignInCode(browser, baseURL!, email), 'candidate');
  const tour = tourOf(page);
  await expect(tour).toContainText('Welcome to Rolish');
  // It does not stand in the way of the first step.
  const first = page.getByRole('link', { name: 'Add your resume' });
  await first.click({ trial: true });
  await tour.getByRole('button', { name: 'Show me around' }).click();
  expect(await walk(page, 8)).toEqual([
    'jobs',
    'why',
    'pitch',
    'send',
    'web-resume',
    'practice',
    'network',
    'replies',
  ]);
  await expect(page).toHaveURL(/\/home$/);
  await expectWellPlaced(page);
  await tour.getByRole('button', { name: 'Add your resume' }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(tour).toHaveCount(0);
  // Seen once, it does not come back by itself.
  await page.goto('/home');
  await expect(first).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(tour).toHaveCount(0);
});

test('a candidate with jobs sees their own, and goes on after a reload and elsewhere', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const read = (email: string) => readSignInCode(browser, baseURL!, email);
  seedMatches(await signInToTour(page, read, 'candidate'));
  await page.reload();
  const tour = tourOf(page);
  // Now that Home has their things on it, the welcome is a real one, over the page.
  await expect(tour).toContainText('8 stops, about 2 minutes');
  await expect(tour.getByRole('button', { name: 'Show me around' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tour).toHaveAttribute('data-stop', 'jobs', { timeout: 30_000 });
  await page.keyboard.press('ArrowRight');
  await expect(tour).toHaveAttribute('data-stop', 'why', { timeout: 30_000 });
  await expect(page).toHaveURL(/\/matches\/\d+$/);
  await expectWellPlaced(page);
  await page.keyboard.press('ArrowRight');
  await expect(tour).toHaveAttribute('data-stop', 'pitch', { timeout: 30_000 });
  await expectWellPlaced(page);
  await page.waitForLoadState('networkidle');

  await page.reload();
  await expect(tour).toHaveAttribute('data-stop', 'pitch', { timeout: 30_000 });
  // Another page, as on another device: the way back is there, and the page can be used.
  await page.goto('/groups');
  await expect(tour).toContainText('You were at stop 3 of 8');
  await expectNoSidewaysScroll(page);
  await tour.getByRole('button', { name: 'Go on' }).click();
  await expect(tour).toHaveAttribute('data-stop', 'pitch', { timeout: 30_000 });

  const kept = page.waitForResponse((response) => response.request().method() === 'POST');
  await page.keyboard.press('Escape');
  await expect(tour).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'start it again' })).toBeVisible();
  await kept;
  // The tip about this button would say the same once more.
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await expect(tour).toHaveCount(0);
  await expect(page.getByTestId('tip')).toHaveCount(0);

  // Asked for from Me, it starts at its first stop.
  await page.getByRole('button', { name: /Me/ }).first().click();
  await page.getByRole('link', { name: 'Help', exact: true }).click();
  await page.getByRole('link', { name: 'Take the tour' }).click();
  await expect(tour).toHaveAttribute('data-stop', 'jobs', { timeout: 30_000 });
});

test('a new hiring member is shown around before their company is set up', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await signInToTour(page, (email) => readSignInCode(browser, baseURL!, email), 'hiring');
  const tour = tourOf(page);
  const name = page.getByTestId('join-form').getByLabel('Your name');
  await name.click({ trial: true });
  await tour.getByRole('button', { name: 'Show me around' }).click();
  expect(await walk(page, 6)).toEqual([
    'role',
    'application',
    'compare',
    'answer',
    'people',
    'company',
  ]);
  await tour.getByRole('button', { name: 'Set it up now' }).click();
  await expect(tour).toHaveCount(0);
  await expect(name).toBeFocused();
});

test('"Not now" is kept, and How it works starts the tour', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await signInAsNew(page, browser, baseURL!, 'tour-later');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Add your resume' })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(tourOf(page)).toHaveCount(0);
  await page.goto('/how-it-works');
  await page.getByRole('link', { name: 'Take the tour' }).click();
  await expect(tourOf(page)).toHaveAttribute('data-stop', 'jobs', { timeout: 30_000 });
});

test('somebody without an account can try both sides', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'See how it works' }).click();
  await expect(page).toHaveURL(/\/see-how-it-works$/);
  const sample = page.getByTestId('try-it');
  for (let step = 0; step < 3; step += 1)
    await sample.getByRole('button', { name: 'Next' }).click();
  await expect(sample.getByRole('link', { name: 'Start with your email' })).toHaveAttribute(
    'href',
    '/sign-in',
  );
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'Hiring', exact: true }).click();
  await expect(page).toHaveURL(/as=hiring$/);
  await expect(sample).toContainText('Say who you need');
  await expectNoSidewaysScroll(page);
});
