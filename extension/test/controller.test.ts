import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RolishApi } from '../src/api';
import { Controller, type ChromeLike, type StartInput } from '../src/controller';
import { FakeChrome } from './fake-chrome';
import {
  ACCOUNT_LABEL,
  FORBIDDING_ID,
  INTERVIEWS,
  NOTICE_SHA,
  OTHER_CODE,
  OTHER_LABEL,
  PAIRING_CODE,
} from './fixtures';
import { startMockServer, type MockServer } from './mock-server';

const CALL_TAB = 7;
/** A second code for the same account. */
const AGAIN_CODE = 'ABCDEFGH';
let server: MockServer;
let fake: FakeChrome;
let clock: number;
let cleared: number;

function boot(): Controller {
  // A fresh Controller over the same fake browser is what a restarted service worker is.
  return new Controller({
    chrome: fake.api as unknown as ChromeLike,
    origin: server.origin,
    createApi: (getToken) => new RolishApi({ origin: server.origin, getToken }),
    now: () => clock,
    uuid: () => crypto.randomUUID(),
    clearChunks: async () => {
      cleared += 1;
    },
  });
}

const input = (over: Partial<StartInput> = {}): StartInput => ({
  tabId: CALL_TAB,
  mode: 'everyone',
  toldParticipants: true,
  wearsHeadphones: false,
  employerOverride: false,
  noticeCopied: true,
  interviewId: 'int_101',
  interviewLabel: 'Tamarind Labs, Product Manager',
  platform: 'meet',
  micPermission: 'granted',
  ...over,
});

async function paired(): Promise<Controller> {
  const c = boot();
  expect((await c.pair(PAIRING_CODE)).ok).toBe(true);
  return c;
}

async function recording(over: Partial<StartInput> = {}): Promise<Controller> {
  const c = await paired();
  await c.openConsent(CALL_TAB);
  const r = await c.start(input(over));
  expect(r).toMatchObject({ ok: true });
  return c;
}

const onlySession = () => [...server.sessions.values()][0];

beforeEach(async () => {
  server = await startMockServer({
    pairingCodes: {
      [PAIRING_CODE]: ACCOUNT_LABEL,
      [OTHER_CODE]: OTHER_LABEL,
      [AGAIN_CODE]: ACCOUNT_LABEL,
    },
    interviews: INTERVIEWS,
    forbiddingInterviewIds: [FORBIDDING_ID],
  });
  fake = new FakeChrome();
  clock = Date.parse('2026-12-26T10:00:00.000Z');
  cleared = 0;
});
afterEach(() => server.close());

describe('controller: pairing', () => {
  it('keeps the token in local extension storage and shows only the label', async () => {
    const c = await paired();
    const view = await c.view();
    expect(view).toMatchObject({ paired: true, accountLabel: ACCOUNT_LABEL });
    expect(JSON.stringify(view)).not.toContain([...server.tokens][0]);
    expect(JSON.stringify(fake.session)).not.toContain([...server.tokens][0]);
    expect(JSON.stringify(fake.local)).toContain([...server.tokens][0]);
  });

  it('tidies a typed code before sending it', async () => {
    const c = boot();
    expect((await c.pair(' k7m2-qx9p ')).ok).toBe(true);
  });

  it('reports a wrong code in plain words', async () => {
    const r = await boot().pair('ZZZZZZZZ');
    expect(r).toMatchObject({ ok: false, error: { code: 'pairing_code_invalid' } });
  });

  it('disconnecting revokes the token on the server and forgets it here', async () => {
    const c = await paired();
    await c.disconnect();
    expect(server.tokens.size).toBe(0);
    expect(fake.local).toEqual({});
    expect((await c.view()).paired).toBe(false);
  });

  it('will not disconnect in the middle of a recording', async () => {
    const c = await recording();
    expect(await c.disconnect()).toMatchObject({ ok: false });
    expect(server.tokens.size).toBe(1);
  });
});

describe('controller: capture never starts by itself', () => {
  it('waking up, tab events and banner messages while idle start nothing', async () => {
    const c = await paired();
    await c.recover();
    await c.onTabUpdated(CALL_TAB);
    await c.onTabRemoved(CALL_TAB);
    await c.onBannerMessage(CALL_TAB, 'resume');
    await c.onOffscreenEvent({ type: 'drained' });
    expect(fake.streamIdCalls).toEqual([]);
    expect(fake.offscreenCreated).toEqual([]);
    expect(server.sessions.size).toBe(0);
    expect((await c.view()).session.phase).toBe('idle');
  });

  it('refuses to start without first opening the consent step', async () => {
    const c = await paired();
    expect(await c.start(input())).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
    expect(fake.offscreenCreated).toEqual([]);
  });

  it('refuses to open the consent step when not connected', async () => {
    expect(await boot().openConsent(CALL_TAB)).toMatchObject({
      ok: false,
      error: { code: 'unauthorised' },
    });
  });
});

describe('controller: consent gate', () => {
  it('refuses to record everyone when the candidate has not said the others were told', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    const r = await c.start(input({ toldParticipants: false }));
    expect(r).toMatchObject({ ok: false, error: { code: 'gate', reason: 'tell_participants' } });
    expect(server.sessions.size).toBe(0);
    expect(fake.streamIdCalls).toEqual([]);
    expect(fake.offscreenCreated).toEqual([]);
    expect((await c.view()).session.phase).toBe('consent');
  });

  it('refuses "my voice only" with neither headphones nor the others told', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    expect(await c.start(input({ mode: 'mic_only', toldParticipants: false }))).toMatchObject({
      ok: false,
      error: { code: 'gate', reason: 'headphones_or_tell' },
    });
    expect(server.sessions.size).toBe(0);
  });

  it('refuses when the microphone has not been allowed', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    expect(await c.start(input({ micPermission: 'prompt' }))).toMatchObject({
      ok: false,
      error: { reason: 'microphone' },
    });
  });

  it('sends the consent choice, time, mode and notice hash with the session', async () => {
    await recording();
    expect(onlySession()?.request).toMatchObject({
      mode: 'everyone',
      tracks: ['tab', 'mic'],
      interviewId: 'int_101',
      platform: 'meet',
      startedAt: '2026-12-26T10:00:00.000Z',
      consent: {
        noticeMode: 'told_participants',
        confirmedAt: '2026-12-26T10:00:00.000Z',
        noticeVersion: 1,
        noticeTextSha256: NOTICE_SHA,
        noticeCopied: true,
      },
      employerCheck: { result: 'no_known_rule', overrideConfirmedAt: null },
    });
  });
});

describe('controller: only the tab the candidate confirmed on', () => {
  const OTHER_TAB = 3;

  it('goes back to the beginning when the popup opens on another tab', async () => {
    const c = await paired();
    await c.openConsent(OTHER_TAB);
    const again = boot();
    await again.opened(CALL_TAB);
    expect((await again.view()).session).toMatchObject({ phase: 'idle', tabId: null });
    expect(await again.start(input())).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
    expect(fake.streamIdCalls).toEqual([]);
    expect(fake.injected.size).toBe(0);
    expect(server.sessions.size).toBe(0);
  });

  it('goes back too when it cannot tell which tab it is on', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    await c.opened(null);
    expect((await c.view()).session.phase).toBe('idle');
  });

  it('keeps the step when the popup opens again on the same tab', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    await c.opened(CALL_TAB);
    expect((await c.view()).session).toMatchObject({ phase: 'consent', tabId: CALL_TAB });
  });

  it('refuses a start from any other tab, and asks for the ticks again', async () => {
    const c = await paired();
    await c.openConsent(OTHER_TAB);
    expect(await c.start(input({ tabId: CALL_TAB }))).toMatchObject({
      ok: false,
      error: { code: 'wrong_tab' },
      view: { session: { phase: 'idle' } },
    });
    expect(fake.streamIdCalls).toEqual([]);
    expect(fake.injected.size).toBe(0);
    expect(server.sessions.size).toBe(0);
  });

  it('forgets the step when its tab is closed', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    await c.onTabRemoved(CALL_TAB);
    expect((await c.view()).session.phase).toBe('idle');
  });

  it('leaves a running recording alone when the popup opens elsewhere', async () => {
    const c = await recording();
    await c.opened(OTHER_TAB);
    expect((await c.view()).session).toMatchObject({ phase: 'recording', tabId: CALL_TAB });
  });
});

describe('controller: starting', () => {
  it('captures the call tab, shows the banner and the badge, and starts the recorder', async () => {
    const c = await recording();
    expect(fake.streamIdCalls).toEqual([CALL_TAB]);
    expect(fake.injected.has(CALL_TAB)).toBe(true);
    expect(fake.badge.text).toBe('REC');
    expect(fake.offscreenCreated.length).toBe(1);
    expect(fake.calls('offscreen/start')[0]).toMatchObject({
      sessionId: onlySession()?.id,
      mode: 'everyone',
      streamId: `stream-${CALL_TAB}`,
    });
    expect((await c.view()).session).toMatchObject({
      phase: 'recording',
      tabId: CALL_TAB,
      mode: 'everyone',
    });
  });

  it('in my-voice-only mode never asks the browser for the tab audio', async () => {
    await recording({ mode: 'mic_only', toldParticipants: false, wearsHeadphones: true });
    expect(fake.streamIdCalls).toEqual([]);
    expect(fake.calls('offscreen/start')[0]).toMatchObject({ mode: 'mic_only', streamId: null });
    expect(onlySession()?.request).toMatchObject({
      mode: 'mic_only',
      tracks: ['mic'],
      consent: { noticeMode: 'mic_only', micOnlyBasis: 'headphones' },
    });
  });

  it('works without a linked interview and records that the employer was not checked', async () => {
    await recording({ interviewId: null, interviewLabel: null });
    expect(onlySession()?.request).toMatchObject({
      interviewId: null,
      employerCheck: { result: 'not_checked' },
    });
  });

  it('records nothing when the banner cannot be shown on the call tab', async () => {
    fake.uninjectable.add(CALL_TAB);
    const c = await paired();
    await c.openConsent(CALL_TAB);
    expect(await c.start(input())).toMatchObject({ ok: false, error: { code: 'banner' } });
    expect(server.sessions.size).toBe(0);
    expect(fake.calls('offscreen/start')).toEqual([]);
  });

  it('cleans up fully when the recorder cannot start', async () => {
    fake.offscreenReplies['offscreen/start'] = () => ({ ok: false, error: 'microphone' });
    const c = await paired();
    await c.openConsent(CALL_TAB);
    expect(await c.start(input())).toMatchObject({ ok: false, error: { code: 'capture' } });
    expect(onlySession()?.deleted).toBe(true);
    expect(fake.injected.has(CALL_TAB)).toBe(false);
    expect(fake.offscreenOpen).toBe(false);
    expect(fake.badge.text).toBe('');
    expect((await c.view()).session.phase).toBe('idle');
  });
});

describe('controller: refusals keep the server’s own words', () => {
  it.each([
    [429, 'rate_limited', 'limit', 'You have reached today’s limit of recordings.'],
    [409, 'employer_forbids', 'employer_forbids', 'Northwind Looms does not allow notetakers.'],
    [422, 'consent_required', 'consent_required', 'Please update the notetaker.'],
  ] as const)('%i %s', async (status, code, shown, message) => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    server.refuseSession(status, code, message);
    expect(await c.start(input())).toMatchObject({ ok: false, error: { code: shown, message } });
    expect(fake.injected.size).toBe(0);
    expect((await c.view()).session.phase).toBe('consent');
  });
});

describe('controller: employer rules', () => {
  it('checks the employer itself and refuses without the override, whatever the popup says', async () => {
    const c = await paired();
    await c.openConsent(CALL_TAB);
    const r = await c.start(input({ interviewId: FORBIDDING_ID }));
    expect(r).toMatchObject({ ok: false, error: { code: 'gate', reason: 'employer_override' } });
    expect(server.sessions.size).toBe(0);
  });

  it('starts with the override and logs when it was given', async () => {
    await recording({ interviewId: FORBIDDING_ID, employerOverride: true });
    expect(onlySession()?.request.employerCheck).toEqual({
      result: 'forbids',
      overrideConfirmedAt: '2026-12-26T10:00:00.000Z',
    });
  });

  it('answers the popup with the employer rule', async () => {
    const c = await paired();
    expect(await c.employerCheck(FORBIDDING_ID)).toEqual({
      policy: 'forbids',
      companyName: 'Northwind Looms',
    });
  });

  it('fails safe: if the check cannot be made it does not block', async () => {
    server.breakEmployerCheck();
    const c = await paired();
    expect(await c.employerCheck('int_101')).toEqual({ policy: 'not_checked', companyName: null });
    await c.openConsent(CALL_TAB);
    expect(await c.start(input())).toMatchObject({ ok: true });
    expect(onlySession()?.request.employerCheck.result).toBe('not_checked');
  });
});

describe('controller: pause, resume, stop', () => {
  it('pauses and resumes the recorder and keeps the badge and banner in step', async () => {
    const c = await recording();
    clock += 60_000;
    expect(await c.pause()).toMatchObject({ ok: true });
    expect(fake.calls('offscreen/pause').length).toBe(1);
    expect(fake.badge.text).toBe('II');
    expect(fake.tabMessages.at(-1)).toMatchObject({
      tabId: CALL_TAB,
      msg: { type: 'banner/state', phase: 'paused' },
    });
    clock += 30_000;
    expect(await c.resume()).toMatchObject({ ok: true });
    expect(fake.calls('offscreen/resume').length).toBe(1);
    expect(fake.badge.text).toBe('REC');
    expect((await c.view()).session).toMatchObject({ phase: 'recording', pausedTotalMs: 30_000 });
  });

  it('stop ends the recording, removes the banner and waits for the uploads', async () => {
    const c = await recording();
    expect(await c.stop()).toMatchObject({ ok: true });
    expect(fake.calls('offscreen/stop').length).toBe(1);
    expect(fake.injected.has(CALL_TAB)).toBe(false);
    expect((await c.view()).session.phase).toBe('stopping');
    expect(onlySession()?.finished).toBeNull();
  });

  it('when the last chunk is confirmed it finishes the session and leaves nothing behind', async () => {
    const c = await recording({ mode: 'mic_only' });
    clock += 90_000;
    await c.stop();
    await c.onOffscreenEvent({ type: 'drained' });
    expect(onlySession()?.finished).toEqual({
      endedAt: '2026-12-26T10:01:30.000Z',
      reason: 'stopped',
      tracks: [{ track: 'mic', chunkCount: 2, lostSeqs: [] }],
    });
    expect((await c.view()).session.phase).toBe('uploaded');
    expect(fake.offscreenOpen).toBe(false);
    expect(cleared).toBe(1);
    expect(fake.local.pending).toBeUndefined();
    expect(fake.badge.text).toBe('');
  });

  it('waits for pieces saved after "everything is sent" was reported', async () => {
    const c = await recording({ mode: 'mic_only' });
    fake.offscreenReplies['offscreen/stop'] = () => ({
      ok: true,
      tracks: [{ track: 'mic', chunkCount: 2 }],
      pending: 2,
    });
    fake.offscreenReplies['offscreen/pending'] = () => ({ ok: true, pending: 2 });
    // An earlier piece was confirmed in the moment of the Stop, and its report is read after it.
    await Promise.all([c.stop(), c.onOffscreenEvent({ type: 'drained' })]);
    expect(onlySession()?.finished).toBeNull();
    expect(cleared).toBe(0);
    expect(fake.offscreenOpen).toBe(true);
    expect((await c.view()).session.phase).toBe('stopping');

    fake.offscreenReplies['offscreen/pending'] = () => ({ ok: true, pending: 0 });
    await c.onOffscreenEvent({ type: 'drained' });
    expect(onlySession()?.finished).toMatchObject({ tracks: [{ track: 'mic', chunkCount: 2 }] });
    expect((await c.view()).session.phase).toBe('uploaded');
  });

  it('a "drained" report while still recording does not finish anything', async () => {
    const c = await recording();
    await c.onOffscreenEvent({ type: 'drained' });
    expect(onlySession()?.finished).toBeNull();
    expect((await c.view()).session.phase).toBe('recording');
  });

  it('refuses pause, resume and stop when nothing is being recorded', async () => {
    const c = await paired();
    for (const r of [await c.pause(), await c.resume(), await c.stop()]) {
      expect(r).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
    }
  });

  it('obeys the banner on the call tab and ignores any other tab', async () => {
    const c = await recording();
    await c.onBannerMessage(99, 'stop');
    expect((await c.view()).session.phase).toBe('recording');
    await c.onBannerMessage(CALL_TAB, 'pause');
    expect((await c.view()).session.phase).toBe('paused');
    await c.onBannerMessage(CALL_TAB, 'stop');
    expect((await c.view()).session.phase).toBe('stopping');
  });

  it('stops when the call tab is closed', async () => {
    const c = await recording();
    await c.onTabRemoved(CALL_TAB);
    expect((await c.view()).session).toMatchObject({
      phase: 'stopping',
      finishReason: 'tab_closed',
    });
  });

  it('stops when the recorder says the tab audio ended', async () => {
    const c = await recording();
    await c.onOffscreenEvent({ type: 'ended', reason: 'tab_closed' });
    expect((await c.view()).session.phase).toBe('stopping');
  });

  it('pauses itself when the banner can no longer be shown on the call tab', async () => {
    const c = await recording();
    fake.uninjectable.add(CALL_TAB);
    await c.onTabUpdated(CALL_TAB);
    expect((await c.view()).session).toMatchObject({ phase: 'paused', pauseReason: 'banner_lost' });
    expect(await c.resume()).toMatchObject({ ok: false, error: { code: 'banner' } });
    fake.uninjectable.delete(CALL_TAB);
    expect(await c.resume()).toMatchObject({ ok: true });
  });

  it('puts the banner back after the call page reloads', async () => {
    const c = await recording();
    fake.injected.clear();
    await c.onTabUpdated(CALL_TAB);
    expect(fake.injected.has(CALL_TAB)).toBe(true);
    expect((await c.view()).session.phase).toBe('recording');
  });
});

describe('controller: delete', () => {
  it('abort deletes the audio here and on the server and returns to idle', async () => {
    const c = await recording();
    expect(await c.abort()).toMatchObject({ ok: true });
    expect(fake.calls('offscreen/abort').length).toBe(1);
    expect(onlySession()?.deleted).toBe(true);
    expect(cleared).toBe(1);
    expect(fake.offscreenOpen).toBe(false);
    expect(fake.injected.has(CALL_TAB)).toBe(false);
    expect(fake.local.pending).toBeUndefined();
    expect((await c.view()).session.phase).toBe('idle');
  });

  it('remembers a server delete that failed and retries it on the next wake', async () => {
    const c = await recording();
    const id = onlySession()?.id;
    const token = [...server.tokens][0] ?? '';
    server.tokens.clear(); // the server refuses for now
    await c.abort();
    expect(fake.local.pendingDeletes).toEqual([
      { sessionId: id, accountId: onlySession()?.accountId },
    ]);
    expect((await c.view()).undeleted).toBe(1);
    server.tokens.add(token);
    await boot().recover();
    expect(onlySession()?.deleted).toBe(true);
    expect(fake.local.pendingDeletes).toBeUndefined();
    expect((await boot().view()).undeleted).toBe(0);
  });

  it('keeps saying so when the browser was removed at Rolish, until the same account is back', async () => {
    const c = await recording();
    server.tokens.clear();
    expect(await c.abort()).toMatchObject({ ok: true, view: { undeleted: 1 } });
    // Somebody else connects this browser. "Not found" for them is not "deleted".
    const other = await c.pair(OTHER_CODE);
    expect(other).toMatchObject({ ok: true, view: { accountLabel: OTHER_LABEL, undeleted: 1 } });
    await boot().recover();
    expect((await boot().view()).undeleted).toBe(1);
    expect(onlySession()?.deleted).toBe(false);
    expect(await c.pair(AGAIN_CODE)).toMatchObject({ ok: true, view: { undeleted: 0 } });
    expect(onlySession()?.deleted).toBe(true);
  });

  it('takes "not found" as done for the same account only', async () => {
    const c = await recording();
    const accountId = onlySession()?.accountId;
    fake.local.pendingDeletes = [
      { sessionId: 'ses_998', accountId },
      { sessionId: 'ses_999', accountId: 'acc_somebody' },
      'ses_997', // kept by a version that did not say whose it was
    ];
    await c.recover();
    expect(fake.local.pendingDeletes).toEqual([
      { sessionId: 'ses_999', accountId: 'acc_somebody' },
      { sessionId: 'ses_997', accountId: null },
    ]);
  });

  it('forgets a delete the candidate says they made at Rolish', async () => {
    const c = await recording();
    server.tokens.clear();
    await c.abort();
    expect(await c.forgetDeletes()).toMatchObject({ ok: true, view: { undeleted: 0 } });
    expect(fake.local.pendingDeletes).toBeUndefined();
  });

  it('does not hand a waiting recording to another account', async () => {
    const c = await recording({ mode: 'mic_only' });
    await c.stop();
    const { token } = fake.local.auth as { token: string };
    server.tokens.delete(token);
    expect(await c.pair(OTHER_CODE)).toMatchObject({
      ok: false,
      error: { code: 'other_account' },
      view: { accountLabel: ACCOUNT_LABEL, session: { phase: 'stopping' } },
    });
    expect(server.tokens.size).toBe(0); // the new key was handed back
    expect(await c.pair(AGAIN_CODE)).toMatchObject({ ok: true });
  });
});

describe('controller: surviving restarts', () => {
  it('a restarted service worker picks the recording up from session storage', async () => {
    await recording();
    const again = boot();
    await again.recover();
    expect((await again.view()).session.phase).toBe('recording');
    expect(await again.pause()).toMatchObject({ ok: true });
    expect(fake.offscreenCreated.length).toBe(1); // the recorder was not restarted
  });

  it('if the recorder died, it sends what is on disk and finishes as interrupted', async () => {
    await recording({ mode: 'mic_only' });
    await boot().onOffscreenEvent({ type: 'recorded', track: 'mic', chunkCount: 3 });
    fake.offscreenOpen = false; // the offscreen document crashed
    const again = boot();
    await again.recover();
    expect((await again.view()).session).toMatchObject({
      phase: 'stopping',
      finishReason: 'interrupted',
    });
    expect(fake.streamIdCalls).toEqual([]); // capture is not restarted without the candidate
    expect(fake.calls('offscreen/start').length).toBe(1);
    expect(fake.calls('offscreen/drain')[0]).toMatchObject({ sessionId: onlySession()?.id });
    await again.onOffscreenEvent({ type: 'drained' });
    expect(onlySession()?.finished).toMatchObject({
      reason: 'interrupted',
      tracks: [{ track: 'mic', chunkCount: 3 }],
    });
  });

  it('after a browser restart it finds the unfinished session and sends the rest', async () => {
    await recording({ mode: 'mic_only' });
    await boot().onOffscreenEvent({ type: 'recorded', track: 'mic', chunkCount: 1 });
    fake.restartBrowser();
    const again = boot();
    await again.recover();
    expect((await again.view()).session).toMatchObject({
      phase: 'stopping',
      sessionId: onlySession()?.id,
    });
    expect(fake.calls('offscreen/drain').length).toBe(1);
    await again.onOffscreenEvent({ type: 'drained' });
    expect(onlySession()?.finished).toMatchObject({ reason: 'interrupted' });
    expect((await again.view()).session.phase).toBe('uploaded');
  });

  it('throws away audio that could not be sent for a day', async () => {
    await recording({ mode: 'mic_only' });
    fake.restartBrowser();
    clock += 25 * 60 * 60 * 1000;
    const again = boot();
    await again.recover();
    expect(cleared).toBeGreaterThanOrEqual(1);
    expect(fake.calls('offscreen/drain')).toEqual([]);
    expect(onlySession()?.finished).toMatchObject({ reason: 'interrupted' });
    expect(fake.local.pending).toBeUndefined();
  });

  it('shows when uploads are held up because the connection to Rolish was removed', async () => {
    const c = await recording();
    await c.stop();
    await c.onOffscreenEvent({
      type: 'progress',
      stats: { pending: 2, confirmed: 5, lost: [], blocked: 'unauthorised' },
    });
    expect((await c.view()).session.upload).toMatchObject({ pending: 2, blocked: 'unauthorised' });
  });
});
