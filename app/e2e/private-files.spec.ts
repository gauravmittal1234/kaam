import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

const RESUME_TEXT = readFileSync(path.join(__dirname, 'fixtures/resume.txt'), 'utf8');

test('a candidate records a voice intro; nobody else can fetch it or their resume', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await signInAsNew(page, browser, baseURL as string, 'owner');

  // Confirm a profile from a pasted resume.
  await page.goto('/onboarding');
  await page.getByText('Paste the text instead').click();
  await page.getByLabel('Resume text').fill(RESUME_TEXT);
  await page.getByRole('button', { name: 'Read this text' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your profile' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Confirm profile' }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  await page.goto('/profile');

  // Record with the browser's test-tone microphone. Stopping early is refused.
  await page.getByRole('button', { name: 'Record intro' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.waitForTimeout(2_000);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Record at least 20' })).toBeVisible();

  await page.getByRole('button', { name: 'Record intro' }).click();
  await expect(page.getByText(/Stops by itself at 60 seconds/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Stop' }).click();

  // Preview, then save.
  await expect(page.getByLabel('Your new recording')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record again' })).toBeVisible();
  await page.getByRole('button', { name: 'Save intro' }).click();
  await expect(page.getByText('Voice intro saved.')).toBeVisible();
  const player = page.getByLabel('Your voice intro');
  await expect(player).toBeVisible();
  await expectNoSidewaysScroll(page);

  const voicePath = await player.getAttribute('src');
  const resumePath = await page
    .getByRole('link', { name: /The resume you gave us/ })
    .getAttribute('href');
  expect(voicePath).toMatch(/^\/api\/profile\/voice-intro\/\d+$/);
  expect(resumePath).toMatch(/^\/api\/profile\/resume\/\d+$/);

  // The owner gets both, with the right types, and audio supports byte ranges.
  const voice = await page.request.get(voicePath as string);
  expect(voice.status()).toBe(200);
  expect(voice.headers()['content-type']).toMatch(/^audio\/(webm|mp4|ogg)$/);
  expect(voice.headers()['accept-ranges']).toBe('bytes');
  expect(voice.headers()['cache-control']).toBe('private, no-store');
  const part = await page.request.get(voicePath as string, { headers: { range: 'bytes=0-99' } });
  expect(part.status()).toBe(206);
  expect(part.headers()['content-range']).toMatch(/^bytes 0-99\/\d+$/);
  expect((await part.body()).length).toBe(100);
  const resume = await page.request.get(resumePath as string);
  expect(resume.status()).toBe(200);
  expect(await resume.text()).toContain('Lantern Labs (fictional)');

  // A second candidate gets 404 for both; someone signed out gets 401.
  const otherContext = await browser.newContext({ baseURL });
  const otherPage = await otherContext.newPage();
  try {
    await signInAsNew(otherPage, browser, baseURL as string, 'other');
    for (const target of [voicePath, resumePath]) {
      const response = await otherPage.request.get(target as string);
      expect(response.status()).toBe(404);
      expect(await response.text()).not.toContain('Lantern');
    }
  } finally {
    await otherContext.close();
  }
  const signedOut = await browser.newContext({ baseURL });
  try {
    expect((await signedOut.request.get(voicePath as string)).status()).toBe(401);
    expect((await signedOut.request.get(resumePath as string)).status()).toBe(401);
  } finally {
    await signedOut.close();
  }

  // Delete asks first, then removes the recording for good.
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.getByText('Voice intro deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record intro' })).toBeVisible();
  expect((await page.request.get(voicePath as string)).status()).toBe(404);
});
