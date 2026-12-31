import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from './test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

const APP_DIR = path.resolve(__dirname, '..');

function run(script: string, ...args: string[]): void {
  execFileSync('npx', ['tsx', `scripts/${script}`, ...args], {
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

test('the funnel starts empty, fills with what was sent, and moves with the pace', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'funnel');
  run('e2e-seed-matches.ts', email);

  await page.goto('/home');
  const card = page.getByTestId('home-funnel');
  await expect(card.getByTestId('funnel-week')).toContainText('0 of 5 sent');
  await expect(card.getByRole('link', { name: 'Open your funnel' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Nothing is booked, so the calendar is the real fortnight with nothing on it.
  await page.goto('/offers');
  const calendar = page.getByRole('region', { name: 'Your calendar' });
  await expect(calendar.getByRole('listitem')).toHaveCount(14);
  await expect(calendar).not.toContainText(/Example|A company|10:30 am/);
  await expect(page.getByText('Nothing booked or offered yet')).toBeVisible();
  await expectNoSidewaysScroll(page);

  run('e2e-seed-funnel.ts', email, '24', '3', '1', '0');
  await page.goto('/home');
  // Home has the drawing, this week, and the way to all of it.
  await expect(card.getByTestId('funnel-week')).toContainText(/[1-9]\d* of 5 sent/);
  await expect(card.getByTestId('next-interview')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await card.getByRole('link', { name: 'Open your funnel' }).click();
  await expect(page).toHaveURL(/\/progress$/);

  // The funnel comes first, and this week with one job under it.
  await expect(page.getByTestId('funnel-headline')).toHaveText(/^[1-9]\d* sent, /);
  await expect(
    page.getByTestId('plan-next').getByRole('link', { name: /^Start pitch/ }),
  ).toBeVisible();
  await expect(page.getByTestId('funnel-pace')).toBeVisible();

  // The pointer is still where the link was, and resting on a step chooses it.
  await page.mouse.move(0, 0);
  // The furthest step with something in it is chosen first.
  const step = (name: string) => page.getByTestId(`funnel-step-${name}`);
  await expect(step('interview')).toHaveAttribute('aria-pressed', 'true');
  await expect(step('applied')).toContainText('24');
  await expect(page.getByTestId('funnel-list')).toContainText('Reached an interview');
  const detail = page.getByTestId('funnel-detail');
  await expect(detail).toContainText('1 application reached an interview');
  await step('applied').click();
  await expect(detail).toContainText('Most applications end here. That is usual.');
  await page.keyboard.press('ArrowRight');
  await expect(step('replied')).toBeFocused();
  // What is usual shows when it is asked for.
  await expect(page.getByTestId('funnel-handles')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Compare with usual rates' }).check();
  await expect(page.getByTestId('funnel-step-replied')).toContainText('no target');
  await expect(page.getByTestId('funnel-action')).toHaveAttribute('href', '/tracker');

  const pace = page.getByTestId('funnel-pace');
  const slider = page.getByRole('slider', { name: 'Applications a week' });
  await expect(slider).toHaveValue('5');
  await slider.fill('10');
  await expect(pace).toHaveText('About 2 interviews a month, and an offer in about 8 months');
  await expect(page.getByTestId('funnel-quicker')).toContainText('Send 2 more a week');
  // A handle on the drawing moves the same goal: 50 px up is ten more a week.
  const handle = page.getByTestId('funnel-handles').getByText('10 a week');
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  if (!box) throw new Error('The handle is not on the page.');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 50, { steps: 5 });
  await page.mouse.up();
  await expect(slider).toHaveValue('20');
  await slider.fill('30');
  await expect(page.getByTestId('funnel-headline')).toHaveText(/^[1-9]\d* sent, \d+ to go$/);
  await expect(pace).toHaveText('About 5 interviews a month, and an offer in about 3 months');
  await expect(page.getByTestId('funnel-saved')).toHaveText('Saved');
  const roleType = page.getByRole('button', { name: /^Role type/ });
  await roleType.click();
  await page.getByRole('dialog', { name: 'Role type' }).getByText('Sales', { exact: true }).click();
  await expect(page.getByTestId('funnel-step-applied')).toContainText('205');
  await expect(page.getByTestId('funnel-saved')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Where these figures come from' }).click();
  await expect(page.getByRole('link', { name: /Talent Trends Report/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expectNoSidewaysScroll(page);

  await page.reload();
  await expect(slider).toHaveValue('30');
  await expect(roleType).toContainText('Sales');
  await page.goto('/home');
  await expect(card.getByTestId('funnel-week')).toContainText('of 30 sent');
});

test('with a few applications, the page of them says what this week still asks for', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'funnel-few');
  run('e2e-seed-matches.ts', email);
  run('e2e-seed-funnel.ts', email, '2', '1', '0', '0');
  await page.goto('/tracker');
  const card = page.getByTestId('home-funnel');
  await expect(card.getByTestId('funnel-headline')).toHaveText(
    /^\d+ more applications to reach your goal this week$/,
  );
  await expect(card.getByTestId('funnel-step-applied')).toContainText('2');
  await expect(card.getByTestId('funnel-step-replied')).toContainText('1 Heard back');
  await expectNoSidewaysScroll(page);
});
