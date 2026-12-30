import type { FinishReason, Track } from '../contract';
import { tracksOf, type MarkInput, type PageSessionRequest } from '../page-contract';
import {
  CannotStart,
  Engine,
  openMicrophone,
  shareCall,
  SILENT_AFTER_MS,
  type StartProblem,
  type Streams,
  type Surface,
} from './engine';
import { api, Sender, SendError, type SendState } from './sender';
import { DeviceStore, type KeptMark, type KeptSession } from './store';

/**
 * The recording of this browser. It lives beside the pages, not in one of them: a person can go
 * from the recording to any other page of Rolish, and it goes on. Only one tab records at a
 * time. The others show the same sign, and their buttons reach the tab that records.
 */

export type Phase = 'none' | 'starting' | 'recording' | 'paused' | 'ending' | 'sent';

/** What a person should know now. One at a time, the most pressing first. */
export type Notice =
  | 'sharing_ended'
  | 'mic_ended'
  | 'mic_muted'
  | 'no_call_sound'
  | 'no_voice'
  | 'device_full'
  | 'signed_out'
  | 'offline'
  | 'near_limit';

export interface Side {
  level: number;
  heard: boolean;
  isNow: boolean;
}

export interface Snapshot {
  phase: Phase;
  /** The recorder is another tab of this browser. */
  isElsewhere: boolean;
  title: string;
  /** Which of their interviews it belongs to. */
  interviewId: string | null;
  setting: PageSessionRequest['setting'];
  mode: PageSessionRequest['mode'];
  surface: Surface;
  ms: number;
  sides: Partial<Record<Track, Side>>;
  /** One entry a second: which side was speaking. The strip on the screen is drawn from it. */
  tape: { you: number; others: number }[];
  marks: MarkInput[];
  notice: Notice | null;
  waiting: number;
  sendState: SendState;
  /** The address of the notes, once it is known. */
  notesId: number | null;
  /** A recording that broke off, and can be carried on. */
  broken: { clientSessionId: string; title: string; ms: number; startedAtMs: number } | null;
}

const NOTHING: Snapshot = {
  phase: 'none',
  isElsewhere: false,
  title: '',
  interviewId: null,
  setting: 'call',
  mode: 'everyone',
  surface: null,
  ms: 0,
  sides: {},
  tape: [],
  marks: [],
  notice: null,
  waiting: 0,
  sendState: 'done',
  notesId: null,
  broken: null,
};
export const nothing = () => NOTHING;

const LOCK = 'rolish-recording';
const CHANNEL = 'rolish-recording';
/** A tab that has said nothing for this long has gone. It speaks at least every five seconds. */
const GONE_MS = 15_000;
/** Paused because the sound stopped, and nobody came back: then it is over. */
const LEFT_PAUSED_MS = 10 * 60_000;
const FOUR_HOURS_MS = 4 * 60 * 60_000;
const NEAR_LIMIT_MS = FOUR_HOURS_MS - 10 * 60_000;
/** The server closes a recording that nothing was sent to for a day. */
const CARRY_ON_MS = 20 * 60 * 60_000;
const FORGET_MS = 7 * 24 * 60 * 60_000;
/** Bars the strip on the screen keeps. */
const TAPE_MOST = 4 * 60 * 60;

type Command =
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'stop' }
  | { kind: 'mark'; text: string }
  | { kind: 'ask' };
type Message =
  | { from: string; person: number; type: 'state'; snapshot: Snapshot }
  | { from: string; person: number; type: 'command'; command: Command };

export const notesIdOf = (sessionId: string) => Number(sessionId.replace(/^ses_/, ''));

export interface Plan {
  request: PageSessionRequest;
  title: string;
  streams: Streams;
}

class Controller {
  private snapshot = NOTHING;
  private readonly listeners = new Set<() => void>();
  private person = 0;
  private readonly me = crypto.randomUUID();
  private channel: BroadcastChannel | null = null;
  private engine: Engine | null = null;
  private session: KeptSession | null = null;
  private readonly store = new DeviceStore(() => {
    this.isFull = true;
    this.change({});
  });
  private sender: Sender | null = null;
  private isFull = false;
  private ended: 'sharing_ended' | 'mic_ended' | null = null;
  private pausedAt = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private release: () => void = () => undefined;
  private awake: WakeLockSentinel | null = null;
  private heardFromOther = 0;
  private toldAt = 0;
  private startedPiecesAt = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  get = () => this.snapshot;

  /** Once on every candidate page. Another person on the same device starts from nothing. */
  open(person: number): void {
    if (this.person === person) return;
    this.person = person;
    this.snapshot = NOTHING;
    this.channel?.close();
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
    if (this.channel) this.channel.onmessage = ({ data }) => this.hear(data as Message);
    this.sender = new Sender({
      store: this.store,
      api,
      person,
      onChange: (sendState, waiting) => this.change({ sendState, waiting }),
      onFinished: (session) => {
        if (this.snapshot.phase === 'ending' || this.snapshot.phase === 'none') {
          this.change({ phase: 'sent', notesId: notesIdOf(session.sessionId) });
        }
      },
    });
    window.addEventListener('online', () => this.sender?.poke());
    window.addEventListener('beforeunload', (event) => {
      if (this.engine) event.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      void this.stayAwake();
      this.sender?.poke();
    });
    this.tell({ kind: 'ask' });
    void this.findLeftOver();
  }

  private change(part: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...part };
    this.snapshot.notice = this.snapshot.isElsewhere ? this.snapshot.notice : this.noticeNow();
    for (const listener of this.listeners) listener();
  }

  private noticeNow(): Notice | null {
    const { phase, sendState, sides, ms, setting } = this.snapshot;
    if (phase === 'none' || phase === 'sent') return null;
    if (this.ended) return this.ended;
    if (sendState === 'signed_out') return 'signed_out';
    if (phase === 'recording') {
      if (this.engine?.isMicMuted) return 'mic_muted';
      const listened = ms - this.startedPiecesAt;
      if (listened > SILENT_AFTER_MS) {
        if (sides.tab && !sides.tab.heard) return 'no_call_sound';
        if (sides.mic && !sides.mic.heard && (setting !== 'call' || listened > 2 * SILENT_AFTER_MS))
          return 'no_voice';
      }
      if (ms > NEAR_LIMIT_MS) return 'near_limit';
    }
    if (this.isFull) return 'device_full';
    return sendState === 'offline' ? 'offline' : null;
  }

  // --- the other tabs ---------------------------------------------------------------

  private tell(command: Command): void {
    this.channel?.postMessage({ from: this.me, person: this.person, type: 'command', command });
  }
  private share(isNow = false): void {
    if (!this.engine && this.snapshot.phase !== 'sent' && this.snapshot.phase !== 'ending') return;
    if (!isNow && Date.now() - this.toldAt < 900) return;
    this.toldAt = Date.now();
    const snapshot = { ...this.snapshot, tape: [], broken: null };
    this.channel?.postMessage({ from: this.me, person: this.person, type: 'state', snapshot });
  }
  private hear(message: Message): void {
    if (message.from === this.me || message.person !== this.person) return;
    if (message.type === 'command') {
      if (!this.engine) return;
      const { command } = message;
      if (command.kind === 'ask') this.share(true);
      else if (command.kind === 'mark') void this.mark(command.text);
      else void this[command.kind]();
      return;
    }
    if (this.engine) return;
    this.heardFromOther = Date.now();
    this.change({ ...message.snapshot, isElsewhere: true });
    this.watch();
  }

  // --- time -------------------------------------------------------------------------

  /** Moves the clock and the levels. In a page behind others the recorder itself calls it. */
  private watch(): void {
    this.ticker ??= setInterval(() => this.tick(), 100);
  }
  private tick(): void {
    if (!this.engine) {
      if (this.snapshot.isElsewhere && Date.now() - this.heardFromOther > GONE_MS) {
        this.snapshot = { ...NOTHING, broken: this.snapshot.broken };
        this.change({});
        void this.findLeftOver();
      }
      if (!this.snapshot.isElsewhere && this.ticker) {
        clearInterval(this.ticker);
        this.ticker = null;
      }
      return;
    }
    const sides = this.engine.listen();
    const { ms } = this.engine;
    const { tape, phase } = this.snapshot;
    let next = tape;
    if (phase === 'recording') {
      const second = Math.min(TAPE_MOST, Math.floor(ms / 1000) + 1);
      const now = { you: sides.mic?.level ?? 0, others: sides.tab?.level ?? 0 };
      const last = tape.at(-1);
      if (tape.length < second) {
        // A page behind others is asked seldom: what it missed is drawn like what it hears now.
        next = [...tape, ...Array.from({ length: second - tape.length }, () => now)];
      } else if (last && (now.you > last.you || now.others > last.others)) {
        next = [
          ...tape.slice(0, -1),
          { you: Math.max(last.you, now.you), others: Math.max(last.others, now.others) },
        ];
      }
    }
    this.change({ sides, ms, tape: next });
    this.share();
    if (phase === 'paused' && this.ended && Date.now() - this.pausedAt > LEFT_PAUSED_MS) {
      void this.finish(this.ended === 'sharing_ended' ? 'tab_closed' : 'interrupted');
    }
  }

  // --- recording --------------------------------------------------------------------

  /** One recorder for all tabs of this browser. False when another tab has it. */
  private async takeLock(): Promise<boolean> {
    if (!navigator.locks) return true;
    return new Promise((resolve) => {
      void navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        if (!lock) return;
        return new Promise<void>((done) => (this.release = done));
      });
    });
  }

  private async stayAwake(): Promise<void> {
    if (!this.engine || document.visibilityState !== 'visible') return;
    if (this.awake && !this.awake.released) return;
    this.awake = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  }

  private run(session: KeptSession, streams: Streams, from?: { ms: number }): void {
    this.session = session;
    this.ended = null;
    this.startedPiecesAt = from?.ms ?? 0;
    this.engine = new Engine({
      clientSessionId: session.clientSessionId,
      store: this.store,
      streams,
      from: from ? { ms: from.ms, seqs: session.counts } : undefined,
      onEvent: (event) => {
        if (event === 'tick') this.tick();
        else if (event === 'piece') this.sender?.poke();
        else if (event === 'limit') void this.finish('limit');
        else void this.lost(event);
      },
    });
    this.engine.start();
    this.change({
      ...NOTHING,
      phase: 'recording',
      title: session.title,
      interviewId: session.request.interviewId,
      setting: session.request.setting,
      mode: session.request.mode,
      surface: streams.surface,
      ms: from?.ms ?? 0,
      tape: Array.from({ length: Math.floor((from?.ms ?? 0) / 1000) }, () => ({
        you: 0,
        others: 0,
      })),
      notesId: notesIdOf(session.sessionId),
    });
    this.watch();
    this.share(true);
    void this.stayAwake();
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  /**
   * Nothing is recorded before the server has the consent record. The sound was asked for
   * already, straight from the click, because the browser allows it only there.
   */
  async start({ request, title, streams }: Plan): Promise<SendError | 'elsewhere' | null> {
    const letGo = () =>
      [streams.mic, streams.tab].forEach((each) => each?.getTracks().forEach((t) => t.stop()));
    if (this.engine || !(await this.takeLock())) {
      letGo();
      return 'elsewhere';
    }
    this.change({ phase: 'starting', broken: null });
    try {
      const sessionId = await api.create(request);
      const session: KeptSession = {
        clientSessionId: request.clientSessionId,
        person: this.person,
        sessionId,
        request,
        title,
        startedAtMs: Date.now(),
        lastAtMs: 0,
        finish: null,
        lost: [],
        counts: Object.fromEntries(tracksOf(request).map((track) => [track, 0])),
      };
      await this.store.putSession(session);
      this.run(session, streams);
      return null;
    } catch (error) {
      letGo();
      this.release();
      this.change({ ...NOTHING });
      return error instanceof SendError
        ? error
        : new SendError('server_error', 'The recording could not start. Try again.');
    }
  }

  pause = async (): Promise<void> => {
    if (this.snapshot.isElsewhere) return this.tell({ kind: 'pause' });
    if (!this.engine?.isRunning) return;
    this.pausedAt = Date.now();
    this.change({ phase: 'paused' });
    this.share(true);
    await this.engine.pause();
    this.sender?.poke();
  };

  resume = async (): Promise<void> => {
    if (this.snapshot.isElsewhere) return this.tell({ kind: 'resume' });
    if (!this.engine || this.engine.isRunning || this.ended) return;
    this.engine.start();
    this.change({ phase: 'recording' });
    this.share(true);
    void this.stayAwake();
  };

  private async lost(what: 'sharing_ended' | 'mic_ended'): Promise<void> {
    if (!this.engine || this.snapshot.phase === 'ending') return;
    this.ended = what;
    this.pausedAt = Date.now();
    this.change({ phase: 'paused' });
    this.share(true);
    await this.engine.pause();
  }

  /** The same side again, after sharing stopped, a wrong tab, or a headset that went away. */
  replace = async (what: 'call' | 'microphone'): Promise<StartProblem | null> => {
    if (!this.engine) return null;
    try {
      if (what === 'call') {
        const { stream, surface } = await shareCall();
        this.engine.replace('tab', stream);
        this.change({ surface });
      } else {
        this.engine.replace('mic', await openMicrophone(this.snapshot.setting !== 'call'));
      }
    } catch (error) {
      return error instanceof CannotStart ? error.problem : 'unsupported';
    }
    this.ended = null;
    this.startedPiecesAt = this.engine.ms;
    if (!this.engine.isRunning) this.engine.start();
    this.change({ phase: 'recording' });
    this.share(true);
    return null;
  };

  stop = async (): Promise<void> => {
    if (this.snapshot.isElsewhere) return this.tell({ kind: 'stop' });
    await this.finish('stopped');
  };

  private async finish(reason: FinishReason): Promise<void> {
    const { engine, session } = this;
    if (!engine || !session || this.snapshot.phase === 'ending') return;
    this.change({ phase: 'ending' });
    this.share(true);
    await engine.stop();
    await this.store.change(session.clientSessionId, () => ({
      finish: { endedAt: new Date().toISOString(), reason },
      counts: engine.counts,
    }));
    this.engine = null;
    this.session = null;
    this.ended = null;
    this.release();
    void this.awake?.release().catch(() => undefined);
    this.awake = null;
    this.change({});
    this.sender?.poke();
  }

  /** Throw the recording away, here and on the server. */
  discard = async (): Promise<boolean> => {
    const { engine, session } = this;
    if (!engine || !session) return false;
    await engine.stop();
    this.engine = null;
    this.session = null;
    this.release();
    return this.throwAway(session);
  };
  private async throwAway(session: KeptSession): Promise<boolean> {
    try {
      await api.remove(session.sessionId);
    } catch (error) {
      if (!(error instanceof SendError) || error.code !== 'not_found') {
        // Not reachable: end it here, so that the notes can be deleted from their page.
        await this.store.change(session.clientSessionId, () => ({
          finish: { endedAt: new Date().toISOString(), reason: 'interrupted' },
        }));
        this.change({ ...NOTHING, phase: 'ending' });
        this.sender?.poke();
        return false;
      }
    }
    await this.store.forget(session.clientSessionId);
    this.change({ ...NOTHING });
    return true;
  }

  mark = async (text: string): Promise<void> => {
    const words = text.trim().slice(0, 1000);
    if (words === '') return;
    if (this.snapshot.isElsewhere) return this.tell({ kind: 'mark', text: words });
    if (!this.session) return;
    const mark: KeptMark = {
      clientSessionId: this.session.clientSessionId,
      clientMarkId: crypto.randomUUID(),
      atMs: this.snapshot.ms,
      text: words,
    };
    this.change({
      marks: [
        ...this.snapshot.marks,
        { clientMarkId: mark.clientMarkId, atMs: mark.atMs, text: words },
      ],
    });
    await this.store.putMark(mark);
    this.sender?.poke();
  };

  /** Seen: the notes page was opened, or the message was put away. */
  settle = (): void => {
    if (this.snapshot.phase === 'sent') this.change({ ...NOTHING });
  };

  // --- what a closed tab left behind ------------------------------------------------

  private async findLeftOver(): Promise<void> {
    for (const old of await this.store.everybody()) {
      if (Date.now() - old.startedAtMs > FORGET_MS) await this.store.forget(old.clientSessionId);
    }
    if (this.engine || this.snapshot.isElsewhere) return;
    const locks = await navigator.locks?.query().catch(() => null);
    if (locks?.held?.some(({ name }) => name === LOCK)) return;
    const sessions = await this.store.sessions(this.person);
    if (this.engine) return;
    const open = sessions.find((each) => each.finish === null);
    if (open) {
      // Too old for the server, or a file whose page was closed: write up what is there.
      const isTooOld = Date.now() - open.startedAtMs > CARRY_ON_MS;
      if (isTooOld || open.request.source === 'file') return this.finishBroken(open);
      this.change({
        broken: {
          clientSessionId: open.clientSessionId,
          title: open.title,
          ms: open.lastAtMs,
          startedAtMs: open.startedAtMs,
        },
      });
    }
    if (sessions.length > 0) this.sender?.poke();
  }
  private async theBroken(): Promise<KeptSession | undefined> {
    const id = this.snapshot.broken?.clientSessionId;
    return (await this.store.sessions(this.person)).find((each) => each.clientSessionId === id);
  }
  /** What was still being written when the tab closed is a piece like any other. */
  private async closePieces(session: KeptSession): Promise<void> {
    for (const piece of await this.store.pieces(session.clientSessionId)) {
      if (piece.isGrowing) await this.store.putPiece({ ...piece, isGrowing: false });
    }
  }
  private async finishBroken(session: KeptSession): Promise<void> {
    await this.closePieces(session);
    await this.store.change(session.clientSessionId, () => ({
      finish: { endedAt: new Date().toISOString(), reason: 'interrupted' },
    }));
    this.change({ ...NOTHING, phase: 'ending' });
    this.sender?.poke();
  }

  /** What the broken recording needs before it can go on: a click has to ask for it. */
  brokenSetting = async () => (await this.theBroken())?.request ?? null;

  carryOn = async (streams: Streams): Promise<boolean> => {
    const session = await this.theBroken();
    if (!session || !(await this.takeLock())) return false;
    await this.closePieces(session);
    const now = (await this.theBroken()) ?? session;
    this.run(now, streams, { ms: now.lastAtMs });
    this.sender?.poke();
    return true;
  };
  finishLeftOver = async (): Promise<void> => {
    const session = await this.theBroken();
    if (session) await this.finishBroken(session);
  };
  discardLeftOver = async (): Promise<void> => {
    const session = await this.theBroken();
    if (session) await this.throwAway(session);
  };

  // --- a file the person made themselves --------------------------------------------

  /** Pieces that are ready already, sent the same way as a recording's. */
  async sendPieces(
    request: PageSessionRequest,
    title: string,
    pieces: AsyncIterable<{ startMs: number; durationMs: number; bytes: ArrayBuffer }>,
    endedAt: Date,
  ): Promise<SendError | null> {
    const id = request.clientSessionId;
    let sessionId: string;
    if (this.engine || !(await this.takeLock())) {
      return new SendError('rate_limited', 'Another tab is recording. Finish that one first.');
    }
    try {
      sessionId = await api.create(request);
    } catch (error) {
      this.release();
      return error instanceof SendError ? error : new SendError('server_error', 'Try again.');
    }
    await this.store.putSession({
      clientSessionId: id,
      person: this.person,
      sessionId,
      request,
      title,
      startedAtMs: Date.now(),
      lastAtMs: 0,
      finish: null,
      lost: [],
      counts: { mic: 0 },
    });
    let seq = 0;
    try {
      for await (const piece of pieces) {
        await this.store.putPiece({
          ...piece,
          key: `${id}:mic:${String(seq).padStart(4, '0')}`,
          clientSessionId: id,
          track: 'mic',
          seq,
          isGrowing: false,
        });
        seq += 1;
        await this.store.change(id, () => ({ counts: { mic: seq } }));
        this.sender?.poke();
      }
    } catch {
      this.release();
      await api.remove(sessionId).catch(() => undefined);
      await this.store.forget(id);
      return new SendError('invalid_request', 'This file could not be read to its end.');
    }
    await this.store.change(id, () => ({
      finish: { endedAt: endedAt.toISOString(), reason: 'stopped' },
    }));
    this.release();
    this.change({ phase: 'ending', title, notesId: notesIdOf(sessionId) });
    this.sender?.poke();
    return null;
  }
}

let one: Controller | null = null;
export const recording = (): Controller => (one ??= new Controller());
