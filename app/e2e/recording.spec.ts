import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { spokenAudio } from '../src/modules/notetaker/made-up-audio';
import { expectNoSidewaysScroll, signInAsNew } from './helpers';

/**
 * Recording from the Rolish page itself, with nothing installed. Chromium shares a real tab with
 * real sound by its own switch for tests, and hums as the microphone. The fake AI hears only
 * written lines, so on the way to the server the words of a short interview take the place of
 * the hum; the pieces, their times and the rest are what the page really made.
 *
 * Sharing by hand, and real calls on Meet, Zoom and Teams, are for a person:
 * docs/plans/notetaker.md says which were tried.
 */
const SHOTS = process.env.E2E_SHOTS;
const CALL_TITLE = 'Your interview call';
const LINES: Record<string, string[]> = {
  tab: ['0|2|Why do you want this role?', '3|5|The team is six people. Next we meet on Friday.'],
  mic: ['1|3.5|I ran the pricing test at Lantern Labs.'],
};

const PHONE =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

let context: BrowserContext;

test.beforeEach(async ({ baseURL }, info) => {
  const { viewport, isMobile, hasTouch, userAgent } = info.project.use;
  const browser = await chromium.launch({
    channel: 'chromium',
    // Playwright mutes the browser, and a muted tab has no sound to share.
    ignoreDefaultArgs: ['--mute-audio'],
    args: [
      '--disable-audio-output',
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--auto-accept-camera-and-microphone-capture',
      `--auto-select-tab-capture-source-by-title=${CALL_TITLE}`,
    ],
  });
  context = await browser.newContext({
    baseURL,
    viewport,
    isMobile,
    hasTouch,
    // No phone browser shares the sound of another app or tab, and the page knows a phone by this.
    userAgent: isMobile ? PHONE : userAgent,
  });
});
test.afterEach(async () => {
  const browser = context.browser();
  await context.close();
  await browser?.close();
});

async function shot(page: Page, name: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  if (!SHOTS) return;
  await page.screenshot({ path: path.join(SHOTS, `${name}-${page.viewportSize()?.width}.png`) });
}

/** The hum of the pretend devices becomes words, with a matching check sum. */
async function giveWords(page: Page): Promise<string[]> {
  const sent: string[] = [];
  await page.route('**/api/notetaker/page/sessions/*/chunks/**', async (route) => {
    const request = route.request();
    const [track, seq] = new URL(request.url()).pathname.split('/').slice(-2) as [string, string];
    const real = request.postDataBuffer();
    // The page sent sound and nothing else: a WebM file, and never one with a picture.
    expect(real?.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    expect(real?.includes('A_OPUS')).toBe(true);
    expect(real?.includes('V_VP')).toBe(false);
    sent.push(`${track}/${seq}`);
    const body = Buffer.from(spokenAudio(seq === '0' ? (LINES[track] ?? []) : []));
    await route.continue({
      postData: body,
      headers: {
        ...request.headers(),
        'content-length': String(body.length),
        'x-chunk-sha256': createHash('sha256').update(body).digest('hex'),
      },
    });
  });
  return sent;
}

/** A page of its own that plays a tone, standing in for the call. */
async function openCall(): Promise<Page> {
  const call = await context.newPage();
  await call.route('**/the-call', (route) =>
    route.fulfill({ contentType: 'text/html', body: `<title>${CALL_TITLE}</title>` }),
  );
  await call.goto('/the-call');
  await call.evaluate(() => {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.3;
    tone.connect(volume).connect(audio.destination);
    tone.start();
  });
  return call;
}

const noteReady = async (page: Page) =>
  expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'What they asked' })).toBeVisible();
  }).toPass({ timeout: 60_000, intervals: [1000, 2000, 3000] });

test('a call is recorded from the page, seen on every page, survives a reload and becomes notes', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'Only a computer can share the sound of a call.');
  test.setTimeout(180_000);
  const page = await context.newPage();
  await signInAsNew(page, browser, baseURL as string, 'record');
  await openCall();
  await page.bringToFront();
  const sent = await giveWords(page);

  await page.goto('/notetaker');
  await page.getByRole('link', { name: /Record an interview/ }).click();
  await expect(page.getByRole('heading', { name: 'Tell them first' })).toBeVisible();

  // Nothing starts before the others were told.
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Tell the others first' })).toBeVisible();
  await page.getByText('I have told everyone, and nobody minds').click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByTestId('live')).toBeVisible();
  await expect(page.getByTestId('record-clock')).toHaveText('0:03', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await page.getByLabel(/A note at/).fill('Ask about travel');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Ask about travel')).toBeVisible();
  await expect(page.locator('[data-side="others"][data-on]')).toBeVisible();
  await expect(page.locator('[data-side="you"] rect').first()).toBeAttached();
  await shot(page, 'live');

  // It goes on, in sight, on the other pages.
  await page.getByRole('link', { name: 'Home' }).first().click();
  const bar = page.getByTestId('recording-bar');
  await expect(bar).toContainText('Recording');
  await bar.getByRole('button', { name: 'Pause' }).click();
  await expect(bar).toContainText('Paused');
  await bar.getByRole('button', { name: 'Go on' }).click();
  await shot(page, 'bar');

  // The page goes away in the middle. What was said is kept, and can be written up.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'A recording broke off' })).toBeVisible();
  await page.getByRole('link', { name: 'Carry on' }).click();
  await expect(page.getByRole('button', { name: 'Carry on recording' })).toBeVisible();
  await shot(page, 'broken');
  await page.getByRole('button', { name: 'Carry on recording' }).click();
  await expect(page.getByTestId('live')).toBeVisible();
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish and write it up' }).click();
  await expect(page.getByRole('heading', { name: 'All of it reached Rolish' })).toBeVisible({
    timeout: 30_000,
  });
  expect(sent).toContain('tab/0');
  expect(sent).toContain('mic/0');
  await shot(page, 'sent');
  await page.getByRole('button', { name: 'Open the notes' }).click();
  await page.waitForURL(/\/notetaker\/\d+$/);
  await noteReady(page);
  await expect(page.getByTestId('own-marks')).toContainText('Ask about travel');
  await expect(page.getByTestId('turn').first()).toContainText('Why do you want this role?');

  // Put a word right, say who it was, and have the notes written again.
  await page
    .getByRole('button', { name: /Correct what was said/ })
    .first()
    .click({ force: true });
  await page.getByLabel('Sentence 1').fill('Why do you want this job?');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('edited')).toBeVisible();
  await page.getByRole('button', { name: 'Write the notes again' }).click();
  await expect(page.getByTestId('edited')).toBeHidden({ timeout: 30_000 });

  // A copy, with only the parts that were picked.
  await page.getByRole('button', { name: 'Take a copy' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download as PDF' }).click();
  expect((await file).suggestedFilename()).toBe('interview-notes.pdf');
  await page.keyboard.press('Escape');

  await page.goto('/notetaker');
  await page.getByRole('searchbox', { name: 'Search all interviews' }).fill('pricing');
  await expect(page.getByTestId('hits')).toContainText('pricing test');
});

test('a conversation in person is recorded with one microphone, also on a phone', async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150_000);
  const page = await context.newPage();
  await signInAsNew(page, browser, baseURL as string, 'room');
  const sent = await giveWords(page);
  LINES.mic = ['0|2|Why do you want this role?', '2|4|I ran the pricing test at Lantern Labs.'];
  await page.goto('/notetaker/record');
  const inPerson = page.getByRole('radio', { name: /In person or on the phone/ });
  if (info.project.name === 'desktop-1440') {
    await inPerson.check();
  } else {
    // Only what works there is offered, and the microphone is picked already.
    await expect(inPerson).toBeChecked();
    await expect(page.getByRole('radiogroup').getByRole('radio')).toHaveCount(2);
    await expect(page.getByText('Your browser will ask you this')).toHaveCount(0);
    await shot(page, 'before-phone');
  }
  await page.getByText('I have told everyone, and nobody minds').click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByTestId('record-clock')).toHaveText('0:04', { timeout: 15_000 });
  await shot(page, 'live-room');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish and write it up' }).click();
  await page.getByRole('button', { name: 'Open the notes' }).click({ timeout: 30_000 });
  await page.waitForURL(/\/notetaker\/\d+$/);
  await noteReady(page);
  expect(sent).toEqual(['mic/0']);

  if (info.project.name !== 'desktop-1440') {
    // Closed until asked for, and the row says what is to be put right.
    const row = page.locator('summary', { hasText: 'Transcript' });
    await expect(row).toContainText('Say who spoke in');
    await expect(page.getByTestId('turn').first()).toBeHidden();
    await row.click();
  }
  // Nobody is named until the person says who spoke.
  await page
    .getByRole('group', { name: /Who said this at 0:00/ })
    .getByText('Them')
    .click();
  await expect(page.getByTestId('turn').first()).toHaveAttribute('data-speaker', 'Others');
  await expectNoSidewaysScroll(page);
});
