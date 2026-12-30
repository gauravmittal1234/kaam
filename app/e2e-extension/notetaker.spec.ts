import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fictionalEmail, readSignInCode, requestCode } from '../e2e/helpers';

/**
 * The extension's real build in Chromium, paired with the real app by a real code, recording
 * both sides of a "call" and one side alone, until the notes can be read in the app.
 *
 * Chrome gives an extension a tab's sound only after a click on its toolbar button, which a
 * test cannot make. Chromium's own switch for tests (`--allowlisted-extension-id`) stands in
 * for that click here, and nothing in the extension is changed for it. The click itself, and
 * real calls on Meet, Zoom and Teams, are for a person: `extension/MANUAL_TEST.md`.
 */
const live = process.env.LIVE_LLM === '1';
const EXTENSION = path.resolve(__dirname, '../../extension');
const DIST = path.join(EXTENSION, 'dist-e2e');

/** Chromium names an unpacked extension after its folder. */
const EXTENSION_ID = [...createHash('sha256').update(DIST).digest('hex').slice(0, 32)]
  .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
  .join('');

let folder: string;
let context: BrowserContext;

function speak(voice: string, words: string, file: string): string {
  const spoken = path.join(folder, `${file}.aiff`);
  const wav = path.join(folder, `${file}.wav`);
  execFileSync('say', ['-v', voice, '-o', spoken, words]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', spoken, '-ar', '48000', '-ac', '1', wav]);
  return wav;
}

/**
 * A new browser profile in which the candidate has already said yes to Chrome's question.
 * Not `--use-fake-ui-for-media-stream`: that switch also answers for the tab's sound, with
 * "Requested device not found".
 */
function allowMicrophone(profile: string): void {
  mkdirSync(path.join(profile, 'Default'), { recursive: true });
  // Chrome counts in microseconds from 1601, and forgets an answer without a recent time.
  const now = String((Date.now() + 11_644_473_600_000) * 1000);
  const answer = { last_modified: now, setting: 1 };
  const media_stream_mic = { [`chrome-extension://${EXTENSION_ID}/,*`]: answer };
  writeFileSync(
    path.join(profile, 'Default', 'Preferences'),
    JSON.stringify({ profile: { content_settings: { exceptions: { media_stream_mic } } } }),
  );
}

test.beforeEach(async ({ baseURL }) => {
  execFileSync('node', ['build.mjs', '--e2e', ...(live ? ['--full-chunks'] : [])], {
    cwd: EXTENSION,
    env: { ...process.env, ROLISH_ORIGIN: new URL(baseURL as string).origin },
  });
  folder = mkdtempSync(path.join(tmpdir(), 'rolish-ext-'));
  const mine = live
    ? speak(
        'Aman',
        '[[slnc 9000]] At Lantern Labs I tested two prices with four thousand customers, and revenue went up. I will send you my case study tonight.',
        'mic',
      )
    : null;
  allowMicrophone(path.join(folder, 'profile'));
  context = await chromium.launchPersistentContext(path.join(folder, 'profile'), {
    channel: 'chromium',
    headless: true,
    baseURL,
    // Playwright mutes the browser, and a muted tab gives the extension only silence. Sound
    // goes to a pretend device instead, so nothing is heard in the room.
    ignoreDefaultArgs: ['--mute-audio'],
    args: [
      '--disable-audio-output',
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      `--allowlisted-extension-id=${EXTENSION_ID}`,
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      // The switch above for the tab's sound makes Chromium refuse the microphone; this gives
      // it back. The extension itself still looks for the saved answer (`allowMicrophone`).
      '--auto-accept-camera-and-microphone-capture',
      ...(mine ? [`--use-file-for-fake-audio-capture=${mine}%noloop`] : []),
    ],
  });
});

test.afterEach(async () => {
  await context.close();
  rmSync(folder, { recursive: true, force: true });
});

/** Sign in, get a code on the connect page, and type it into the extension. */
async function connect(baseURL: string): Promise<{ app: Page; call: Page; popup: Page }> {
  const app = await context.newPage();
  const email = fictionalEmail('extension');
  await requestCode(app, email);
  const browser = await chromium.launch();
  await app.getByLabel('Code').fill(await readSignInCode(browser, baseURL, email));
  await browser.close();
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app).toHaveURL(/\/home$/);
  await app.goto('/notetaker/connect');
  await app.getByRole('button', { name: 'Get a code' }).click();
  const code = (await app.getByTestId('pairing-code').innerText()).trim();

  const allow = await context.newPage();
  await allow.goto(`chrome-extension://${EXTENSION_ID}/permission.html`);
  await allow.getByRole('button', { name: 'Allow the microphone' }).click();
  await expect(allow.getByRole('status')).toContainText('Microphone allowed');
  await allow.close();

  // Any page of the app stands in for the call: it is the one site the extension may touch
  // without a click on its toolbar button.
  const call = await context.newPage();
  await call.goto('/sign-in?call');
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const callUrl = call.url();
  const tabId = await worker.evaluate(async (url) => {
    const { chrome } = globalThis as unknown as {
      chrome: { tabs: { query(filter: object): Promise<{ id?: number; url?: string }[]> } };
    };
    return (await chrome.tabs.query({})).findLast((tab) => tab.url === url)?.id;
  }, callUrl);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html?tab=${tabId}`);
  await popup.getByLabel('Code from Rolish').fill(code);
  await popup.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(popup.getByRole('heading', { name: 'Ready when you are' })).toBeVisible();
  await expect(app.getByTestId('browser-row')).toBeVisible();
  return { app, call, popup };
}

/** Make the call page speak, or hum when there is no real speech to play. */
async function playOnCall(call: Page, wav: string | null): Promise<void> {
  await call.evaluate(
    async (base64) => {
      const audio = new AudioContext();
      if (base64) {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const source = audio.createBufferSource();
        source.buffer = await audio.decodeAudioData(bytes.buffer);
        source.connect(audio.destination);
        source.start();
        return;
      }
      const hum = audio.createOscillator();
      hum.connect(audio.destination);
      hum.start();
    },
    wav ? readFileSync(wav).toString('base64') : null,
  );
}

async function openNotes(app: Page): Promise<void> {
  await app.goto('/notetaker');
  await expect(async () => {
    await app.reload();
    // A hum has no words, and the list says so.
    await expect(app.getByTestId('notes-row')).toContainText(live ? 'Ready' : 'No notes', {
      timeout: 2000,
    });
  }).toPass({ timeout: 120_000 });
  await app.getByTestId('notes-row').getByRole('link').first().click();
  await expect(app.getByText('Deleted. Rolish keeps the words, not the sound')).toBeVisible();
}

test('both sides of a call go from the extension to notes in the app', async ({ baseURL }) => {
  const theirs = live
    ? speak(
        'Daniel',
        'Thanks for joining. Could you tell me about a pricing test you have run? [[slnc 16000]] The team is six people in Pune. Next, there is a case study round on Friday.',
        'tab',
      )
    : null;
  const { app, call, popup } = await connect(baseURL as string);
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel('I have told the other participants').check();
  await popup.getByRole('button', { name: 'Start notes' }).click();
  await expect(popup.getByRole('heading', { name: 'Taking notes' })).toBeVisible();
  await expect(call.locator('rolish-notetaker-sign')).toHaveCount(1);
  await playOnCall(call, theirs);
  await popup.waitForTimeout(live ? 34_000 : 5000);
  await popup.getByRole('button', { name: 'Stop' }).click();
  await expect(popup.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 30_000 });

  await openNotes(app);
  await expect(app.getByText('You and the others on the call')).toBeVisible();
  await expect(app.getByTestId('gap')).toHaveCount(0);
  if (!live) return;
  // Speech that is made up, so it may be printed: this is what a person should read.
  process.stdout.write(`${await app.locator('main').innerText()}\n`);
  await expect(app.locator('[data-speaker="Others"]').first()).toContainText('pricing test');
  await expect(app.locator('[data-speaker="You"]').first()).toContainText('Lantern Labs');
});

test('"my voice only" sends one side, and removing the browser cuts it off', async ({
  baseURL,
}) => {
  test.skip(live, 'One paid run is enough.');
  const { app, popup } = await connect(baseURL as string);
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel(/My voice only/).check();
  await popup.getByLabel(/^I am wearing headphones/).check();
  await popup.getByRole('button', { name: 'Start notes' }).click();
  await expect(popup.getByRole('heading', { name: 'Taking notes' })).toBeVisible();
  await popup.waitForTimeout(3000);
  await popup.getByRole('button', { name: 'Stop' }).click();
  await expect(popup.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 30_000 });
  await openNotes(app);
  // The fact stands on the closed row on a phone, and in the open one on a computer.
  await expect(app.getByText('Your microphone only').filter({ visible: true })).toHaveCount(1);

  await app.goto('/notetaker/connect');
  await app.getByTestId('browser-row').getByRole('button', { name: 'Remove' }).click();
  await app.getByRole('button', { name: /^Yes, remove/ }).click();
  await expect(app.getByTestId('browser-row')).toHaveCount(0);
  await popup.getByRole('button', { name: 'Close' }).click();
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel(/My voice only/).check();
  await popup.getByLabel(/^I am wearing headphones/).check();
  await popup.getByRole('button', { name: 'Start notes' }).click();
  await expect(popup.getByRole('heading', { name: 'Connect to Rolish' })).toBeVisible();
});
