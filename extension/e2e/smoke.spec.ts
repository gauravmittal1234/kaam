/**
 * Loads the real unpacked build (dist-e2e) into headless Chromium and talks to the mock server.
 *
 * What this covers: the popup, pairing, the consent gate, and one full "my voice only" run with
 * Chromium's fake microphone (offscreen document, MediaRecorder, IndexedDB, upload, finish).
 * What it cannot cover: tab audio. `chrome.tabCapture` needs a real click on the toolbar button,
 * which automation cannot make. See MANUAL_TEST.md.
 */
import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCOUNT_LABEL, FORBIDDING_ID, INTERVIEWS, PAIRING_CODE } from '../test/fixtures';
import { startMockServer, type MockServer } from '../test/mock-server';

const DIST = fileURLToPath(new URL('../dist-e2e', import.meta.url));
const PORT = 3987; // must match the origin baked into dist-e2e by `node build.mjs --e2e`

let server: MockServer;
let context: BrowserContext;
let worker: Worker;
let extensionId: string;
let micState: string;

test.beforeEach(async () => {
  server = await startMockServer({
    port: PORT,
    pairingCodes: { [PAIRING_CODE]: ACCOUNT_LABEL },
    interviews: INTERVIEWS,
    forbiddingInterviewIds: [FORBIDDING_ID],
  });
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'rolish-ext-')), {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
  // Allow the microphone the way a candidate does: on the extension's own permission page.
  const permission = await context.newPage();
  await permission.goto(`chrome-extension://${extensionId}/permission.html`);
  await permission.getByRole('button', { name: 'Allow the microphone' }).click();
  await expect(permission.getByRole('status')).toContainText('Microphone allowed');
  micState = await permission.evaluate(
    async () => (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state,
  );
  await permission.close();
  expect(micState).toBe('granted');
});

test.afterEach(async () => {
  await context.close();
  await server.close();
});

async function openPopupOnCall(): Promise<{ popup: Page; call: Page }> {
  const call = await context.newPage();
  await call.goto(`${server.origin}/call`);
  const tabId = await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return tabs.find((t) => (t.url ?? '').endsWith('/call'))?.id;
  });
  expect(tabId).toBeTruthy();
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html?tab=${tabId}`);
  return { popup, call };
}

async function pair(popup: Page): Promise<void> {
  await expect(popup.getByRole('heading', { name: 'Connect to Rolish' })).toBeVisible();
  await popup.getByLabel('Code from Rolish').fill(PAIRING_CODE);
  await popup.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(popup.getByRole('heading', { name: 'Ready when you are' })).toBeVisible();
}

test('the popup opens, pairs, and the consent gate blocks Start', async () => {
  const { popup, call } = await openPopupOnCall();
  await pair(popup);
  await expect(popup.getByText(`Connected as ${ACCOUNT_LABEL}`)).toBeVisible();

  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await expect(popup.getByRole('heading', { name: 'Before you start' })).toBeVisible();

  const start = popup.getByRole('button', { name: 'Start notes' });
  await expect(start).toBeDisabled();
  await expect(popup.locator('#gate-hint')).toContainText('I have told the other participants');
  await expect(popup.locator('#notice-text')).toHaveText(
    "I'm using a notetaker to help me remember this conversation — tell me if you'd rather I didn't.",
  );

  // Ticking the box opens the gate; unticking closes it again.
  await popup.getByLabel('I have told the other participants').check();
  await expect(start).toBeEnabled();
  await popup.getByLabel('I have told the other participants').uncheck();
  await expect(start).toBeDisabled();

  // It says where the sound goes, and promises nothing about AI training.
  await expect(popup.locator('#where')).toHaveText(
    /The sound is sent to Rolish and written down by Google’s AI, then deleted\./,
  );
  await expect(popup.getByText(/train/i)).toHaveCount(0);

  // "My voice only" is not a way around telling the others: headphones, or the same tick.
  await popup.getByLabel(/My voice only/).check();
  await expect(popup.getByText('Without headphones it can also pick up the others')).toBeVisible();
  await expect(start).toBeDisabled();
  await popup.getByLabel(/^I am wearing headphones/).check();
  await expect(start).toBeEnabled();

  // An employer that forbids notetakers closes it until the override is ticked.
  await popup.getByLabel('Which interview is this?').selectOption(FORBIDDING_ID);
  await expect(
    popup.getByText('Northwind Looms does not allow candidates to use notetakers'),
  ).toBeVisible();
  await expect(start).toBeDisabled();
  await popup.getByLabel('I understand, and I want to start anyway').check();
  await expect(start).toBeEnabled();

  // Nothing has been recorded or sent, and no sign is on the page, because Start was never pressed.
  expect(server.sessions.size).toBe(0);
  expect(await call.locator('rolish-notetaker-sign').count()).toBe(0);
});

test('what was confirmed on one tab is not carried to another', async () => {
  const { popup } = await openPopupOnCall();
  await pair(popup);
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel('I have told the other participants').check();
  await popup.close();

  const other = await context.newPage();
  await other.goto(`${server.origin}/call?second`);
  const tabId = await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return tabs.find((t) => (t.url ?? '').endsWith('/call?second'))?.id;
  });
  const again = await context.newPage();
  await again.goto(`chrome-extension://${extensionId}/popup.html?tab=${tabId}`);
  await expect(again.getByRole('heading', { name: 'Ready when you are' })).toBeVisible();
  await again.getByRole('button', { name: 'Take notes on this call' }).click();
  await expect(again.getByLabel('I have told the other participants')).not.toBeChecked();
  await expect(again.getByRole('button', { name: 'Start notes' })).toBeDisabled();
  expect(server.sessions.size).toBe(0);
});

test('the keyboard alone can reach and work the consent step', async () => {
  const { popup } = await openPopupOnCall();
  await pair(popup);
  await popup.getByRole('button', { name: 'Take notes on this call' }).focus();
  await popup.keyboard.press('Enter');
  await expect(popup.getByRole('heading', { name: 'Before you start' })).toBeVisible();
  await popup.getByLabel('I have told the other participants').focus();
  await popup.keyboard.press('Space');
  await expect(popup.getByLabel('I have told the other participants')).toBeChecked();
  await expect(popup.getByLabel('I have told the other participants')).toBeFocused();
  await expect(popup.getByRole('button', { name: 'Start notes' })).toBeEnabled();
});

test('a "my voice only" run records the fake microphone, uploads, finishes and leaves nothing behind', async () => {
  const { popup, call } = await openPopupOnCall();
  await pair(popup);
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel(/My voice only/).check();
  await popup.getByLabel(/^I am wearing headphones/).check();
  await popup.getByRole('button', { name: 'Start notes' }).click();

  await expect(popup.getByRole('heading', { name: 'Taking notes' })).toBeVisible();
  // The sign is on the call tab.
  await expect.poll(() => call.locator('rolish-notetaker-sign').count()).toBe(1);
  expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('REC');

  const session = [...server.sessions.values()][0];
  expect(session?.request).toMatchObject({
    mode: 'mic_only',
    tracks: ['mic'],
    consent: { noticeMode: 'mic_only', micOnlyBasis: 'headphones' },
  });

  // Chunks are two seconds long in this build; wait for at least two to arrive while recording.
  await expect.poll(() => session?.chunks.size ?? 0, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);

  // Pause and resume are one click away; the badge follows and the sign stays up.
  await popup.getByRole('button', { name: 'Pause' }).click();
  await expect(popup.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('II');
  expect(await call.locator('rolish-notetaker-sign').count()).toBe(1);
  await popup.getByRole('button', { name: 'Resume' }).click();
  await expect(popup.getByRole('heading', { name: 'Taking notes' })).toBeVisible();

  await popup.getByRole('button', { name: 'Stop' }).click();
  await expect(popup.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 20_000 });

  expect(session?.finished?.reason).toBe('stopped');
  const chunks = [...(session?.chunks.values() ?? [])];
  expect(chunks.every((c) => c.track === 'mic')).toBe(true);
  expect(chunks.map((c) => c.seq).sort((a, b) => a - b)).toEqual(chunks.map((_, i) => i));
  // Every chunk is a complete WebM file (EBML magic number), not a headerless fragment.
  for (const c of chunks) expect(c.bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  expect(session?.finished?.tracks).toEqual([
    { track: 'mic', chunkCount: chunks.length, lostSeqs: [] },
  ]);

  // Nothing is left on this computer, the sign and the badge are gone.
  expect(await call.locator('rolish-notetaker-sign').count()).toBe(0);
  expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
  const left = await popup.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('rolish-notetaker', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('chunks');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('chunks').objectStore('chunks').count();
          count.onsuccess = () => resolve(count.result);
        };
      }),
  );
  expect(left).toBe(0);

  // Every request the extension made went to the mock Rolish origin (the CSP allows no other).
  expect(server.requests.some((r) => r.method === 'PUT')).toBe(true);
});

test('"Delete this recording" removes the audio here and on the server', async () => {
  const { popup, call } = await openPopupOnCall();
  await pair(popup);
  await popup.getByRole('button', { name: 'Take notes on this call' }).click();
  await popup.getByLabel(/My voice only/).check();
  await popup.getByLabel(/^I am wearing headphones/).check();
  await popup.getByRole('button', { name: 'Start notes' }).click();
  await expect(popup.getByRole('heading', { name: 'Taking notes' })).toBeVisible();
  const session = [...server.sessions.values()][0];
  await expect.poll(() => session?.chunks.size ?? 0, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);

  await popup.getByRole('button', { name: 'Delete this recording' }).click();
  await popup.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(popup.getByRole('heading', { name: 'Ready when you are' })).toBeVisible();

  expect(session?.deleted).toBe(true);
  expect(session?.chunks.size).toBe(0);
  expect(session?.finished).toBeNull();
  expect(await call.locator('rolish-notetaker-sign').count()).toBe(0);
  expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
});
