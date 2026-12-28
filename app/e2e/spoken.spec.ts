import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

const WORDS = {
  now: 'Main abhi Lotus Foods mein store manager hoon, Pune mein, June 2021 se.',
  better:
    'Billing ka time 12 minute se 5 minute kiya. Naye staff ko train kiya. Wastage bhi kaafi kam hua.',
};
const ask = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function type(page: Page, words: string): Promise<void> {
  await page.getByRole('button', { name: 'Type it instead' }).click();
  await page.getByLabel('Your answer').fill(words);
  await page.getByRole('button', { name: 'Next' }).click();
}
async function start(page: Page): Promise<void> {
  await page.goto('/onboarding/tell');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(ask(page, 'What do you do now, and where?')).toBeFocused();
}

test('a candidate tells it out loud, checks every line and gets a profile', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await signInAsNew(page, browser, baseURL as string, 'asha');
  await page.goto('/onboarding');
  await page.getByRole('link', { name: /Tell it, do not type it/ }).click();
  await expect(page.getByText('Speak English, Hindi or a mix.')).toBeVisible();
  await expect(page.getByText(/within an hour at most/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Start' }).click();

  // The browser's made-up microphone gives a tone; the fake AI "hears" the fixture's words.
  for (const question of [
    'What do you do now, and where?',
    'What did you make better, and by how much?',
    'What did you do before that?',
    'What tools and skills do you use every week?',
    'What do you want next?',
  ]) {
    await expect(ask(page, question)).toBeVisible();
    await page.getByRole('button', { name: 'Record your answer' }).click();
    await expect(page.getByRole('timer')).toHaveText(/0:0[2-9]/);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByRole('button', { name: 'Listen to your answer' })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(ask(page, 'Ready to write it up?')).toBeVisible();
  await page.getByRole('button', { name: 'Write it up' }).click();

  await expect(ask(page, 'Check what we wrote')).toBeVisible({ timeout: 30_000 });
  await expectNoSidewaysScroll(page);
  await expect(
    page.getByText('Cut billing time from 12 minutes to 5 minutes').first(),
  ).toBeVisible();
  await expect(page.getByText('“Billing ka time 12 minute se 5 minute kiya”')).toBeVisible();
  // The AI made up 30%. The person's own words stand in its place.
  await expect(page.getByText('30%')).toHaveCount(0);
  await expect(page.getByText('Wastage bhi kaafi kam hua', { exact: true })).toBeVisible();
  // Nothing is kept until they say so.
  await expect(page.getByRole('button', { name: 'Add to my profile' })).toBeDisabled();

  await page.getByRole('button', { name: 'Leave out: Handled cash and returns' }).click();
  await page.getByRole('button', { name: 'Edit: Trained new staff' }).click();
  await page.getByLabel('Your line').fill('Trained the new staff at the till');
  await page.getByRole('button', { name: 'Keep this' }).click();
  await page.getByRole('button', { name: 'Keep the rest' }).click();
  await page.getByLabel('Your name').fill('Asha Sample');
  await page.getByRole('button', { name: /^Add \d+ to my profile$/ }).click();
  await expect(page).toHaveURL(/\/preferences$/);

  await page.goto('/profile');
  await expect(page.getByText('Trained the new staff at the till')).toBeVisible();
  await expect(page.getByText('Handled cash and returns')).toHaveCount(0);
  await expect(page.getByText('Wastage bhi')).toHaveCount(0);
  // What was said is gone.
  await page.goto('/onboarding/tell');
  await expect(ask(page, 'Tell it, do not type it')).toBeVisible();
});

test('answers stay on the page when the connection drops, and typing always works', async ({
  page,
  browser,
  baseURL,
  context,
}) => {
  test.setTimeout(90_000);
  await signInAsNew(page, browser, baseURL as string, 'ravi');
  await start(page);
  await type(page, WORDS.now);
  await type(page, WORDS.better);
  for (let left = 0; left < 3; left += 1) await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Skipped')).toHaveCount(3);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Write it up' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'still on this page' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Write it up' }).click();
  await expect(ask(page, 'Check what we wrote')).toBeVisible({ timeout: 30_000 });
  // Only what was said: the rest of the AI's answer has no words behind it.
  await expect(page.getByText('Bluebird Retail')).toHaveCount(0);
  await page.getByRole('button', { name: 'Throw all of this away' }).click();
  await page.getByRole('button', { name: 'Throw it away' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test('a microphone that is refused, silent or missing leaves a kind way on', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await signInAsNew(page, browser, baseURL as string, 'meera');
  await start(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.getByRole('button', { name: 'Record your answer' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'keeping the microphone off' }),
  ).toBeVisible();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.resolve(new AudioContext().createMediaStreamDestination().stream);
  });
  await page.getByRole('button', { name: 'Record your answer' }).click();
  await expect(page.getByRole('timer')).toHaveText(/0:0[2-9]/);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'could not hear anything' }),
  ).toBeVisible();

  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'MediaRecorder');
  });
  await start(page);
  await expect(page.getByText('This browser cannot record here.')).toBeVisible();
  await expect(page.getByLabel('Your answer')).toBeVisible();
});
