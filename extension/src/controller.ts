import { ApiError, type RolishApi } from './api';
import { CHUNK_SECONDS } from './config';
import { buildConsentRecord, checkGate, type EmployerPolicy, type GateInput } from './consent';
import {
  CHUNK_MIME,
  PAIRING_CODE_PATTERN,
  type FinishReason,
  type Interview,
  type Track,
} from './contract';
import { isCapturing, transition, type NotetakerEvent } from './machine';
import {
  EMPTY_UPLOAD,
  IDLE_SESSION,
  type BannerAction,
  type BannerCommand,
  type ControllerErrorCode,
  type EmployerAnswer,
  type OffscreenCommand,
  type OffscreenEvent,
  type OffscreenReply,
  type Result,
  type SessionState,
  type StartInput,
  type View,
} from './messages';

export type { StartInput } from './messages';

type Area = {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
};

/** The parts of `chrome.*` the controller uses, so tests can pass a fake. */
export interface ChromeLike {
  storage: { session: Area; local: Area };
  tabCapture: { getMediaStreamId(options: { targetTabId: number }): Promise<string> };
  offscreen: {
    createDocument(options: {
      url: string;
      reasons: string[];
      justification: string;
    }): Promise<void>;
    closeDocument(): Promise<void>;
  };
  runtime: {
    getContexts(filter: { contextTypes: string[] }): Promise<unknown[]>;
    getManifest(): { version: string };
    sendMessage(message: unknown): Promise<unknown>;
  };
  scripting: {
    executeScript(options: { target: { tabId: number }; files: string[] }): Promise<unknown>;
  };
  tabs: { sendMessage(tabId: number, message: BannerCommand): Promise<unknown> };
  action: {
    setBadgeText(details: { text: string }): Promise<void>;
    setBadgeBackgroundColor(details: { color: string }): Promise<void>;
    setTitle(details: { title: string }): Promise<void>;
  };
}

export interface ControllerOptions {
  chrome: ChromeLike;
  origin: string;
  createApi(getToken: () => Promise<string | null>): RolishApi;
  now(): number;
  uuid(): string;
  /** Delete every chunk kept on this computer. */
  clearChunks(): Promise<void>;
}

interface Auth {
  token: string;
  tokenId: string;
  accountLabel: string;
  /** Null for a connection made before Rolish sent it. */
  accountId: string | null;
  expiresAt: string;
}

/** A small note in local storage (no audio, no names) so a browser restart can finish the job. */
interface Pending {
  sessionId: string;
  mode: SessionState['mode'];
  createdAtMs: number;
  tracks: SessionState['tracks'];
}

/** A delete Rolish has not confirmed, and whose recording it is. */
interface PendingDelete {
  sessionId: string;
  accountId: string | null;
}

const SESSION_KEY = 'session';
const AUTH_KEY = 'auth';
const PENDING_KEY = 'pending';
const DELETES_KEY = 'pendingDeletes';
/** Audio that could not be sent is thrown away after this long. */
export const KEEP_UNSENT_MS = 24 * 60 * 60 * 1000;

const BADGES: Record<SessionState['phase'], { text: string; color: string; title: string }> = {
  idle: { text: '', color: '#3B3FD8', title: 'Rolish notetaker' },
  consent: { text: '', color: '#3B3FD8', title: 'Rolish notetaker' },
  recording: { text: 'REC', color: '#A3261B', title: 'Rolish notetaker: recording' },
  paused: { text: 'II', color: '#FFB020', title: 'Rolish notetaker: paused' },
  stopping: { text: '...', color: '#3B3FD8', title: 'Rolish notetaker: sending the last pieces' },
  uploaded: { text: '', color: '#3B3FD8', title: 'Rolish notetaker' },
};

const MESSAGES: Record<ControllerErrorCode, string> = {
  not_allowed: 'That cannot be done right now.',
  wrong_tab:
    'That was confirmed on another tab. Press "Take notes on this call" here and confirm again.',
  gate: 'One more step is needed before notes can start.',
  banner:
    'The recording sign could not be shown on the call tab. Open this window on the call tab and try again.',
  capture: 'The recording could not start. Check that the microphone is allowed, then try again.',
  unauthorised: 'This browser is not connected to Rolish. Connect it again.',
  pairing_code_invalid: 'That code is not right or has run out. Get a new code from Rolish.',
  pairing_locked: 'Too many wrong codes. Wait ten minutes and try again.',
  other_account:
    'A recording from another Rolish account is still waiting here. Connect that account, or delete the recording first.',
  limit: 'A limit was reached. Try again later.',
  employer_forbids: 'This employer does not allow notetakers. Tick the box to start anyway.',
  consent_required: 'Rolish did not accept the confirmation. Update the notetaker and try again.',
  network: 'Rolish could not be reached. Check your connection and try again.',
  server: 'Something went wrong at Rolish. Try again in a moment.',
};

/**
 * The brain of the background service worker. It holds nothing in memory between calls: every
 * call loads the state from storage, so a worker that was shut down and restarted carries on.
 */
export class Controller {
  private readonly chrome: ChromeLike;
  private readonly api: RolishApi;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ControllerOptions) {
    this.chrome = options.chrome;
    this.api = options.createApi(async () => (await this.auth())?.token ?? null);
  }

  /* ---------- reading ---------- */

  async view(): Promise<View> {
    const auth = await this.auth();
    return {
      paired: auth !== null,
      accountLabel: auth?.accountLabel ?? null,
      origin: this.options.origin,
      session: await this.load(),
      undeleted: (await this.deletes()).length,
    };
  }

  async listInterviews(): Promise<Interview[] | null> {
    try {
      return await this.api.listInterviews();
    } catch (error) {
      await this.forgetIfRevoked(error);
      return null;
    }
  }

  /** Never throws: when the check cannot be made the answer is `not_checked`. */
  async employerCheck(interviewId: string | null): Promise<EmployerAnswer> {
    if (!interviewId) return { policy: 'not_checked', companyName: null };
    try {
      const r = await this.api.employerCheck(interviewId);
      return { policy: r.policy, companyName: r.companyName };
    } catch {
      return { policy: 'not_checked', companyName: null };
    }
  }

  /* ---------- pairing ---------- */

  pair(rawCode: string): Promise<Result> {
    return this.serial(async () => {
      const code = rawCode.replace(/[\s-]/g, '').toUpperCase();
      if (!PAIRING_CODE_PATTERN.test(code)) return this.fail('pairing_code_invalid');
      const before = await this.auth();
      const state = await this.load();
      const isWaiting = isCapturing(state.phase) || state.phase === 'stopping';
      try {
        const r = await this.api.pair(code, deviceLabel());
        const auth: Auth = {
          token: r.token,
          tokenId: r.tokenId,
          accountLabel: r.accountLabel,
          accountId: r.accountId,
          expiresAt: r.expiresAt,
        };
        await this.chrome.storage.local.set({ [AUTH_KEY]: auth });
        if (isWaiting && before?.accountId && before.accountId !== auth.accountId) {
          // To this account the waiting recording does not exist: its sound would be lost.
          await this.api.revoke().catch(() => undefined);
          await this.chrome.storage.local.set({ [AUTH_KEY]: before });
          return this.fail('other_account');
        }
      } catch (error) {
        return this.fail(codeOf(error));
      }
      await this.recoverNow(); // anything held up for want of a token can go now
      return this.done();
    });
  }

  disconnect(): Promise<Result> {
    return this.serial(async () => {
      const state = await this.load();
      if (isCapturing(state.phase) || state.phase === 'stopping') return this.fail('not_allowed');
      try {
        await this.api.revoke();
      } catch {
        // The token is forgotten here either way; it also expires by itself.
      }
      await this.chrome.storage.local.remove(AUTH_KEY);
      return this.done();
    });
  }

  /* ---------- consent and start ---------- */

  openConsent(tabId: number): Promise<Result> {
    return this.serial(async () => {
      if (!(await this.auth())) return this.fail('unauthorised');
      const state = await this.load();
      if (state.phase === 'uploaded') await this.move(state, 'RESET');
      const fresh = await this.load();
      if (!(await this.move({ ...IDLE_SESSION, phase: fresh.phase, tabId }, 'OPEN_CONSENT')))
        return this.fail('not_allowed');
      return this.done();
    });
  }

  cancelConsent(): Promise<Result> {
    return this.event('CANCEL', () => ({ ...IDLE_SESSION }));
  }

  /**
   * The popup opened on this tab. What was confirmed for one tab says nothing about another, so
   * the step before the start does not follow the candidate from tab to tab.
   */
  opened(tabId: number | null): Promise<void> {
    return this.serial(async () => {
      await this.recoverNow();
      const state = await this.load();
      if (state.phase === 'consent' && state.tabId !== tabId) await this.leaveConsent(state);
    });
  }

  start(input: StartInput): Promise<Result> {
    return this.serial(async () => {
      const state = await this.load();
      if (state.phase !== 'consent') return this.fail('not_allowed');
      // `tabId` is the tab in front of the candidate now. Only the confirmed one is recorded.
      const tabId = state.tabId;
      if (tabId === null || input.tabId !== tabId) {
        await this.leaveConsent(state);
        return this.fail('wrong_tab');
      }
      const auth = await this.auth();
      if (!auth) return this.fail('unauthorised');

      // The employer rule is asked for again here; the popup's word is not taken for it.
      const employer = await this.employerCheck(input.interviewId);
      const gateInput: GateInput = {
        mode: input.mode,
        toldParticipants: input.toldParticipants,
        wearsHeadphones: input.wearsHeadphones,
        employerPolicy: employer.policy,
        employerOverride: input.employerOverride,
        micPermission: input.micPermission,
      };
      const gate = checkGate(gateInput);
      if (!gate.allowed) return this.fail('gate', gate.reason);

      const now = this.options.now();
      const nowIso = new Date(now).toISOString();
      const consent = await buildConsentRecord(gateInput, {
        noticeCopied: input.noticeCopied,
        now: new Date(now),
      });

      // The recording sign goes up before anything is recorded.
      if (!(await this.showBanner(tabId, 'recording'))) return this.fail('banner');

      let sessionId: string;
      try {
        const created = await this.api.createSession({
          clientSessionId: this.options.uuid(),
          interviewId: input.interviewId,
          mode: input.mode,
          tracks: input.mode === 'mic_only' ? ['mic'] : ['tab', 'mic'],
          consent,
          employerCheck: {
            result: employer.policy,
            overrideConfirmedAt: employer.policy === 'forbids' ? nowIso : null,
          },
          platform: input.platform,
          mimeType: CHUNK_MIME,
          chunkSeconds: CHUNK_SECONDS,
          extensionVersion: this.chrome.runtime.getManifest().version,
          startedAt: nowIso,
        });
        sessionId = created.sessionId;
      } catch (error) {
        await this.removeBanner(tabId);
        await this.forgetIfRevoked(error);
        return this.fail(codeOf(error), undefined, wordsOf(error));
      }

      const recordingState: SessionState = {
        ...IDLE_SESSION,
        phase: 'consent',
        sessionId,
        tabId,
        mode: input.mode,
        interviewLabel: input.interviewLabel,
        startedAtMs: now,
        tracks: [],
      };
      // State is saved as "recording" first: if the worker dies in the next few lines, the
      // recovery path finds it and closes the session instead of leaving a hidden recording.
      await this.move(recordingState, 'START');
      await this.setPending({ sessionId, mode: input.mode, createdAtMs: now, tracks: [] });

      let started: OffscreenReply;
      try {
        // In my-voice-only mode the browser is never asked for the tab's audio.
        const streamId =
          input.mode === 'everyone'
            ? await this.chrome.tabCapture.getMediaStreamId({ targetTabId: tabId })
            : null;
        await this.ensureOffscreen();
        started = await this.toOffscreen({
          type: 'offscreen/start',
          sessionId,
          mode: input.mode,
          streamId,
          token: auth.token,
          startedAtMs: now,
        });
      } catch {
        started = { ok: false, error: 'start failed' };
      }
      if (!started.ok) {
        await this.discard(await this.load());
        return this.fail('capture');
      }
      return this.done();
    });
  }

  /* ---------- while recording ---------- */

  pause(reason: 'user' | 'banner_lost' = 'user'): Promise<Result> {
    return this.serial(() => this.pauseNow(reason));
  }

  resume(): Promise<Result> {
    return this.serial(async () => {
      const state = await this.load();
      if (state.phase !== 'paused' || state.tabId === null) return this.fail('not_allowed');
      if (!(await this.showBanner(state.tabId, 'recording'))) return this.fail('banner');
      const reply = await this.toOffscreen({ type: 'offscreen/resume' }).catch(() => null);
      if (!reply?.ok) return this.fail('capture');
      const now = this.options.now();
      await this.move(
        {
          ...state,
          pausedTotalMs: state.pausedTotalMs + (state.pausedAtMs ? now - state.pausedAtMs : 0),
          pausedAtMs: null,
          pauseReason: null,
          problem: null,
        },
        'RESUME',
      );
      return this.done();
    });
  }

  stop(reason: FinishReason = 'stopped'): Promise<Result> {
    return this.serial(() => this.stopNow(reason));
  }

  /** Delete this recording everywhere: on this computer and at Rolish. */
  abort(): Promise<Result> {
    return this.serial(async () => {
      const state = await this.load();
      if (!isCapturing(state.phase) && state.phase !== 'stopping') return this.fail('not_allowed');
      await this.discard(state);
      return this.done();
    });
  }

  /** The candidate says they deleted these at Rolish themselves. */
  forgetDeletes(): Promise<Result> {
    return this.serial(async () => {
      await this.chrome.storage.local.remove(DELETES_KEY);
      return this.done();
    });
  }

  reset(): Promise<Result> {
    return this.event('RESET', () => ({ ...IDLE_SESSION }));
  }

  /* ---------- events from the browser ---------- */

  /** Called whenever the worker wakes and whenever the popup opens. */
  recover(): Promise<void> {
    return this.serial(() => this.recoverNow());
  }

  onTabRemoved(tabId: number): Promise<void> {
    return this.serial(async () => {
      const state = await this.load();
      if (state.tabId !== tabId) return;
      if (state.phase === 'consent') await this.leaveConsent(state);
      if (isCapturing(state.phase)) await this.stopNow('tab_closed');
    });
  }

  /** The call tab finished loading a page: the banner must still be there, or recording pauses. */
  onTabUpdated(tabId: number): Promise<void> {
    return this.serial(async () => {
      const state = await this.load();
      if (!isCapturing(state.phase) || state.tabId !== tabId) return;
      const shown = await this.showBanner(tabId, state.phase === 'paused' ? 'paused' : 'recording');
      if (!shown && state.phase === 'recording') await this.pauseNow('banner_lost');
    });
  }

  onBannerMessage(tabId: number | undefined, action: BannerAction): Promise<void> {
    return this.serial(async () => {
      const state = await this.load();
      if (tabId === undefined || state.tabId !== tabId || !isCapturing(state.phase)) return;
      if (action === 'pause') await this.pauseNow('user');
      if (action === 'stop') await this.stopNow('stopped');
    }).then(async () => {
      if (action === 'resume' && tabId !== undefined && (await this.load()).tabId === tabId)
        await this.resume();
    });
  }

  onOffscreenEvent(event: OffscreenEvent): Promise<void> {
    return this.serial(async () => {
      const state = await this.load();
      if (state.sessionId === null) return;
      if (event.type === 'recorded') {
        const tracks = [
          ...state.tracks.filter((t) => t.track !== event.track),
          { track: event.track, chunkCount: event.chunkCount },
        ];
        await this.save({ ...state, tracks });
        if (isCapturing(state.phase)) {
          await this.setPending({
            sessionId: state.sessionId,
            mode: state.mode,
            createdAtMs: state.startedAtMs ?? this.options.now(),
            tracks,
          });
        }
      } else if (event.type === 'progress') {
        await this.save({ ...state, upload: event.stats });
      } else if (event.type === 'ended') {
        if (isCapturing(state.phase))
          await this.stopNow(
            event.reason === 'limit'
              ? 'limit'
              : event.reason === 'tab_closed'
                ? 'tab_closed'
                : 'interrupted',
          );
      } else if (event.type === 'drained') {
        if (state.phase !== 'stopping') return;
        // The report may be older than the last pieces, so the store itself is asked.
        const reply = await this.toOffscreen({ type: 'offscreen/pending' }).catch(() => null);
        if (reply?.ok && reply.pending === 0) await this.finish(state);
      }
    });
  }

  /* ---------- internals ---------- */

  private async leaveConsent(state: SessionState): Promise<void> {
    await this.move(state, 'CANCEL', { ...IDLE_SESSION });
  }

  private async pauseNow(reason: 'user' | 'banner_lost'): Promise<Result> {
    const state = await this.load();
    if (state.phase !== 'recording') return this.fail('not_allowed');
    await this.toOffscreen({ type: 'offscreen/pause' }).catch(() => null);
    await this.move(
      {
        ...state,
        pausedAtMs: this.options.now(),
        pauseReason: reason,
        problem:
          reason === 'banner_lost'
            ? 'Paused because the call tab moved to another page. Open this window on the call tab to carry on.'
            : null,
      },
      'PAUSE',
    );
    if (state.tabId !== null)
      await this.tellBanner(state.tabId, { type: 'banner/state', phase: 'paused' });
    return this.done();
  }

  private async stopNow(reason: FinishReason): Promise<Result> {
    const state = await this.load();
    if (!isCapturing(state.phase)) return this.fail('not_allowed');
    const reply = await this.toOffscreen({ type: 'offscreen/stop' }).catch(() => null);
    const next: SessionState = {
      ...state,
      endedAtMs: this.options.now(),
      finishReason: reply?.ok ? reason : 'interrupted',
      tracks: reply?.ok && reply.tracks ? reply.tracks : state.tracks,
      pausedAtMs: null,
      pauseReason: null,
      problem: null,
    };
    await this.move(next, 'STOP');
    if (state.tabId !== null) await this.removeBanner(state.tabId);
    await this.setPending({
      sessionId: next.sessionId ?? '',
      mode: next.mode,
      createdAtMs: next.startedAtMs ?? next.endedAtMs ?? 0,
      tracks: next.tracks,
    });
    if (!reply?.ok) await this.drain(next);
    else if (reply.pending === 0) await this.finish(next);
    return this.done();
  }

  private async recoverNow(): Promise<void> {
    await this.retryDeletes();
    let state = await this.load();
    const pending = await this.pending();

    // A browser restart wipes session storage; the note in local storage says what was going on.
    if (state.sessionId === null && pending) {
      state = {
        ...IDLE_SESSION,
        phase: 'stopping',
        sessionId: pending.sessionId,
        mode: pending.mode,
        startedAtMs: pending.createdAtMs,
        endedAtMs: this.options.now(),
        finishReason: 'interrupted',
        tracks: pending.tracks,
      };
      await this.save(state);
    }

    const alive = await this.offscreenExists();
    if (isCapturing(state.phase) && !alive) {
      // The recorder is gone. Capture is never restarted without the candidate; send what is left.
      const moved = transition(state.phase, 'STOP');
      state = {
        ...state,
        phase: moved.state,
        endedAtMs: this.options.now(),
        finishReason: 'interrupted',
      };
      await this.save(state);
      if (state.tabId !== null) await this.removeBanner(state.tabId);
    }
    if (state.phase !== 'stopping') return;

    const age =
      this.options.now() - (pending?.createdAtMs ?? state.startedAtMs ?? this.options.now());
    if (age > KEEP_UNSENT_MS) {
      if (alive) await this.toOffscreen({ type: 'offscreen/abort' }).catch(() => null);
      await this.options.clearChunks();
      await this.finish(state);
      return;
    }
    await this.drain(state);
  }

  /** Ask the offscreen document to send whatever is on disk. It answers with a `drained` event. */
  private async drain(state: SessionState): Promise<void> {
    const auth = await this.auth();
    if (!auth || state.sessionId === null) {
      await this.save({ ...state, upload: { ...state.upload, blocked: 'unauthorised' } });
      return;
    }
    try {
      await this.ensureOffscreen();
      const reply = await this.toOffscreen({
        type: 'offscreen/drain',
        sessionId: state.sessionId,
        token: auth.token,
      });
      if (reply.ok && reply.pending === 0) await this.finish(state);
    } catch {
      // Tried again the next time the worker wakes or the popup opens.
    }
  }

  private async finish(state: SessionState): Promise<void> {
    if (state.sessionId === null) return;
    const lost = (track: Track) =>
      state.upload.lost.filter((l) => l.track === track).map((l) => l.seq);
    const known = state.tracks.length ? state.tracks : [{ track: 'mic' as Track, chunkCount: 0 }];
    let incomplete = false;
    try {
      const r = await this.api.finishSession(state.sessionId, {
        endedAt: new Date(state.endedAtMs ?? this.options.now()).toISOString(),
        reason: state.finishReason ?? 'stopped',
        tracks: known.map((t) => ({
          track: t.track,
          chunkCount: t.chunkCount,
          lostSeqs: lost(t.track),
        })),
      });
      incomplete = r.status === 'incomplete';
    } catch (error) {
      const api = error instanceof ApiError ? error : null;
      if (!api || api.retryable || api.code === 'unauthorised') {
        await this.save({ ...state, problem: MESSAGES[codeOf(error)] });
        return; // tried again on the next wake
      }
      incomplete = true; // the server no longer has this session; nothing more can be done
    }
    await this.closeOffscreen();
    await this.options.clearChunks();
    await this.chrome.storage.local.remove(PENDING_KEY);
    await this.move(
      { ...state, upload: { ...state.upload, pending: 0 }, incomplete, problem: null },
      'UPLOADS_DONE',
    );
  }

  /** Throw the recording away everywhere and go back to idle. */
  private async discard(state: SessionState): Promise<void> {
    await this.toOffscreen({ type: 'offscreen/abort' }).catch(() => null);
    await this.closeOffscreen();
    await this.options.clearChunks();
    if (state.tabId !== null) await this.removeBanner(state.tabId);
    if (state.sessionId !== null) {
      try {
        await this.api.deleteSession(state.sessionId);
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'not_found')
          await this.rememberDelete(state.sessionId);
      }
    }
    await this.chrome.storage.local.remove(PENDING_KEY);
    await this.move(state, 'ABORT', { ...IDLE_SESSION });
  }

  private async rememberDelete(sessionId: string): Promise<void> {
    const accountId = (await this.auth())?.accountId ?? null;
    const others = (await this.deletes()).filter((item) => item.sessionId !== sessionId);
    await this.chrome.storage.local.set({ [DELETES_KEY]: [...others, { sessionId, accountId }] });
  }

  /** "Not found" means gone only to the account the recording belonged to. */
  private async retryDeletes(): Promise<void> {
    const list = await this.deletes();
    const auth = await this.auth();
    if (!list.length || !auth) return;
    const left: PendingDelete[] = [];
    for (const item of list) {
      if (item.accountId !== null && item.accountId !== auth.accountId) {
        left.push(item);
        continue;
      }
      try {
        await this.api.deleteSession(item.sessionId);
      } catch (error) {
        const isGone = error instanceof ApiError && error.code === 'not_found';
        if (!isGone || item.accountId === null) left.push(item);
      }
    }
    if (left.length) await this.chrome.storage.local.set({ [DELETES_KEY]: left });
    else await this.chrome.storage.local.remove(DELETES_KEY);
  }

  private async deletes(): Promise<PendingDelete[]> {
    const raw = (await this.chrome.storage.local.get(DELETES_KEY))[DELETES_KEY];
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item: unknown): PendingDelete[] => {
      if (typeof item === 'string') return [{ sessionId: item, accountId: null }];
      const { sessionId, accountId } = (item ?? {}) as Partial<PendingDelete>;
      return typeof sessionId === 'string' ? [{ sessionId, accountId: accountId ?? null }] : [];
    });
  }

  private async forgetIfRevoked(error: unknown): Promise<void> {
    if (error instanceof ApiError && error.code === 'unauthorised' && error.status === 401) {
      const state = await this.load();
      if (state.sessionId === null) await this.chrome.storage.local.remove(AUTH_KEY);
    }
  }

  /** Apply one state-machine event. Returns false (and changes nothing) if the move is illegal. */
  private async move(
    state: SessionState,
    event: NotetakerEvent,
    replaceWith?: SessionState,
  ): Promise<boolean> {
    const result = transition(state.phase, event);
    if (!result.ok) return false;
    await this.save({ ...(replaceWith ?? state), phase: result.state });
    return true;
  }

  private event(
    event: NotetakerEvent,
    next: (state: SessionState) => SessionState,
  ): Promise<Result> {
    return this.serial(async () => {
      const state = await this.load();
      if (!(await this.move(state, event, next(state)))) return this.fail('not_allowed');
      return this.done();
    });
  }

  private async load(): Promise<SessionState> {
    const raw = (await this.chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as
      SessionState | undefined;
    return raw ? { ...IDLE_SESSION, ...raw } : { ...IDLE_SESSION, upload: { ...EMPTY_UPLOAD } };
  }

  private async save(state: SessionState): Promise<void> {
    await this.chrome.storage.session.set({ [SESSION_KEY]: state });
    const badge = BADGES[state.phase];
    await Promise.all([
      this.chrome.action.setBadgeText({ text: badge.text }),
      this.chrome.action.setBadgeBackgroundColor({ color: badge.color }),
      this.chrome.action.setTitle({ title: badge.title }),
    ]).catch(() => undefined);
    // Tell an open popup. Nobody listening is normal.
    await this.chrome.runtime.sendMessage({ type: 'state/changed' }).catch(() => undefined);
  }

  private async auth(): Promise<Auth | null> {
    const raw = (await this.chrome.storage.local.get(AUTH_KEY))[AUTH_KEY] as Auth | undefined;
    return raw && typeof raw.token === 'string' ? raw : null;
  }

  private async pending(): Promise<Pending | null> {
    return (
      ((await this.chrome.storage.local.get(PENDING_KEY))[PENDING_KEY] as Pending | undefined) ??
      null
    );
  }

  private async setPending(pending: Pending): Promise<void> {
    await this.chrome.storage.local.set({ [PENDING_KEY]: pending });
  }

  private async offscreenExists(): Promise<boolean> {
    return (
      (await this.chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0
    );
  }

  private async ensureOffscreen(): Promise<void> {
    if (await this.offscreenExists()) return;
    await this.chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification:
        'Records the interview the candidate chose to take notes on, and sends it to Rolish.',
    });
  }

  private async closeOffscreen(): Promise<void> {
    if (await this.offscreenExists())
      await this.chrome.offscreen.closeDocument().catch(() => undefined);
  }

  private async toOffscreen(command: OffscreenCommand): Promise<OffscreenReply> {
    const reply = (await this.chrome.runtime.sendMessage({ target: 'offscreen', ...command })) as
      OffscreenReply | undefined;
    return reply ?? { ok: false, error: 'no reply' };
  }

  private async showBanner(tabId: number, phase: 'recording' | 'paused'): Promise<boolean> {
    try {
      await this.chrome.scripting.executeScript({ target: { tabId }, files: ['banner.js'] });
      await this.chrome.tabs.sendMessage(tabId, { type: 'banner/state', phase });
      return true;
    } catch {
      return false;
    }
  }

  private async tellBanner(tabId: number, command: BannerCommand): Promise<void> {
    await this.chrome.tabs.sendMessage(tabId, command).catch(() => undefined);
  }

  private removeBanner(tabId: number): Promise<void> {
    return this.tellBanner(tabId, { type: 'banner/remove' });
  }

  private async done(): Promise<Result> {
    return { ok: true, view: await this.view() };
  }

  /** `words`: the server's own sentence, when it knows better than the general one. */
  private async fail(
    code: ControllerErrorCode,
    reason?: GateInputReason,
    words?: string | null,
  ): Promise<Result> {
    return {
      ok: false,
      view: await this.view(),
      error: { code, message: words ?? MESSAGES[code], ...(reason ? { reason } : {}) },
    };
  }

  /** One thing at a time, so two messages cannot both read and then both write the state. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

type GateInputReason = Extract<ReturnType<typeof checkGate>, { allowed: false }>['reason'];

function codeOf(error: unknown): ControllerErrorCode {
  if (!(error instanceof ApiError)) return 'server';
  switch (error.code) {
    case 'network':
      return 'network';
    case 'unauthorised':
      return 'unauthorised';
    case 'pairing_code_invalid':
      return 'pairing_code_invalid';
    case 'pairing_locked':
      return 'pairing_locked';
    case 'rate_limited':
    case 'limit_reached':
      return 'limit';
    case 'employer_forbids':
    case 'consent_required':
      return error.code;
    default:
      return 'server';
  }
}

/** Refusals only the server can explain: which limit, which employer. Shown as plain text. */
function wordsOf(error: unknown): string | null {
  const isExplained = ['limit', 'employer_forbids', 'consent_required'].includes(codeOf(error));
  return isExplained && error instanceof ApiError && error.message !== error.code
    ? error.message
    : null;
}

function deviceLabel(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const browser = ua.includes('Edg/') ? 'Edge' : 'Chrome';
  const system = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac')
      ? 'Mac'
      : ua.includes('Linux')
        ? 'Linux'
        : 'computer';
  return `${browser} on ${system}`;
}

export type { EmployerPolicy };
