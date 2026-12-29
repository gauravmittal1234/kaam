import { LIMITS, type FinishRequest, type Track } from '../contract';
import { pieceKey, type RecordingStore } from './store';

/**
 * Records in this page, with nothing installed: the call through the browser's own sharing
 * window, and the microphone. Each side has its own series of short, complete files.
 *
 * A page in the background has its timers slowed down, and this page is in the background for
 * the whole call. So pieces are closed when the recorder hands over sound, never by a timer.
 */

/** 32 kbit/s, the rate the extension records at. */
const BITS_PER_SECOND = 32_000;
const FORMAT = 'audio/webm;codecs=opus';
/** How often the recorder hands over sound: the most that a closed tab can lose. */
const HAND_OVER_MS = 5000;
const PIECE_MS = LIMITS.chunkSeconds * 1000;
/** Quieter than this is nobody speaking. */
const HEARD_LEVEL = 0.002;
/** Nothing at all from a side after this long: say so, and what to do. */
export const SILENT_AFTER_MS = 8000;
/** Sound counts as "now" this long after it was heard. */
const NOW_MS = 700;

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  !!navigator.mediaDevices?.getUserMedia &&
  MediaRecorder.isTypeSupported(FORMAT);

/** The browsers that hand over a tab's sound: Chrome and Edge, and others built on them. */
export function canShareSound(): boolean {
  if (!canRecord() || !navigator.mediaDevices.getDisplayMedia) return false;
  const { userAgentData, userAgent } = navigator as Navigator & {
    userAgentData?: { mobile: boolean };
  };
  return userAgentData !== undefined && !userAgentData.mobile && !/Android/i.test(userAgent);
}

export type StartProblem =
  | 'mic_refused'
  | 'mic_missing'
  | 'mic_busy'
  | 'share_cancelled'
  | 'share_blocked'
  | 'share_no_sound'
  | 'unsupported';

export class CannotStart extends Error {
  constructor(readonly problem: StartProblem) {
    super(problem);
    this.name = 'CannotStart';
  }
}

export type Surface = 'browser' | 'window' | 'monitor' | null;
export interface Streams {
  mic: MediaStream;
  tab: MediaStream | null;
  surface: Surface;
}

const stopAll = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());
const nameOf = (error: unknown) => (error instanceof DOMException ? error.name : '');

/**
 * The browser's own window to choose a tab, a window or the screen. It cannot be asked for
 * sound alone, so the picture is stopped before anything else happens: it is never looked at,
 * kept or sent. Must be called straight from a click.
 */
export async function shareCall(): Promise<{ stream: MediaStream; surface: Surface }> {
  const Controller = (
    window as unknown as { CaptureController?: new () => { setFocusBehavior(how: string): void } }
  ).CaptureController;
  const controller = Controller ? new Controller() : null;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1, width: { max: 320 } },
      audio: {
        suppressLocalAudioPlayback: false,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      systemAudio: 'include',
      windowAudio: 'system',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      ...(controller ? { controller } : {}),
    } as unknown as DisplayMediaStreamOptions);
  } catch (error) {
    // Closing the window and a computer's own privacy setting come back under one name.
    throw new CannotStart(
      nameOf(error) === 'NotAllowedError' &&
        !/system/i.test((error as DOMException).message)
        ? 'share_cancelled'
        : 'share_blocked',
    );
  }
  try {
    // Stay here for a moment: both levels should move before the person goes back to the call.
    controller?.setFocusBehavior('no-focus-change');
  } catch {
    // Too late, or a whole screen was chosen. Nothing depends on it.
  }
  const picture = stream.getVideoTracks()[0];
  const surface = (picture?.getSettings().displaySurface as Surface | undefined) ?? null;
  for (const track of stream.getVideoTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  if (stream.getAudioTracks().length === 0) throw new CannotStart('share_no_sound');
  return { stream, surface };
}

export async function openMicrophone(isRoom: boolean): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        // In a room the others sit further away, and cleaning up would take them for noise.
        echoCancellation: !isRoom,
        noiseSuppression: !isRoom,
        autoGainControl: true,
      },
    });
  } catch (error) {
    const name = nameOf(error);
    throw new CannotStart(
      name === 'NotFoundError' || name === 'OverconstrainedError'
        ? 'mic_missing'
        : name === 'NotReadableError' || name === 'AbortError'
          ? 'mic_busy'
          : 'mic_refused',
    );
  }
}

interface Run {
  recorder: MediaRecorder;
  seq: number | null;
  startMs: number;
  parts: Blob[];
  isClosing: boolean;
}
interface Lane {
  track: Track;
  stream: MediaStream;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
  run: Run | null;
  nextSeq: number;
  heardAt: number | null;
  level: number;
}

export type EngineEvent = 'sharing_ended' | 'mic_ended' | 'limit' | 'tick' | 'piece';

export interface EngineOptions {
  clientSessionId: string;
  store: RecordingStore;
  streams: Streams;
  /** Carrying on after a closed tab: where it stopped, and the next number of each side. */
  from?: { ms: number; seqs: Partial<Record<Track, number>> };
  onEvent: (event: EngineEvent) => void;
}

/** 0 to 1, as an ear would put it: talking sits near the middle. */
const shown = (loudness: number) =>
  Math.min(1, Math.max(0, (20 * Math.log10(Math.max(loudness, 1e-5)) + 60) / 50));

export class Engine {
  private readonly lanes: Lane[] = [];
  private readonly context = new AudioContext();
  private before: number;
  private since: number | null = null;
  private readonly saving = new Set<Promise<void>>();
  private isOver = false;

  constructor(private readonly options: EngineOptions) {
    this.before = options.from?.ms ?? 0;
    const { mic, tab } = options.streams;
    if (tab) this.addLane('tab', tab);
    this.addLane('mic', mic);
    void this.context.resume();
  }

  private addLane(track: Track, stream: MediaStream) {
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 32_768;
    this.context.createMediaStreamSource(stream).connect(analyser);
    const old = this.lanes.findIndex((lane) => lane.track === track);
    const lane: Lane = {
      track,
      stream,
      analyser,
      samples: new Float32Array(analyser.fftSize),
      run: null,
      nextSeq: this.lanes[old]?.nextSeq ?? this.options.from?.seqs[track] ?? 0,
      heardAt: null,
      level: 0,
    };
    if (old >= 0) this.lanes[old] = lane;
    else this.lanes.push(lane);
    for (const each of stream.getAudioTracks()) {
      each.addEventListener('ended', () => {
        if (!this.isOver && this.lanes.includes(lane)) {
          this.options.onEvent(track === 'tab' ? 'sharing_ended' : 'mic_ended');
        }
      });
    }
  }

  /** Recorded time, pauses left out. Every time in the notes is counted on this clock. */
  get ms(): number {
    return Math.round(this.before + (this.since === null ? 0 : performance.now() - this.since));
  }
  get isRunning() {
    return this.since !== null;
  }
  get counts(): Partial<Record<Track, number>> {
    return Object.fromEntries(this.lanes.map(({ track, nextSeq }) => [track, nextSeq]));
  }

  /** What each side sounds like now, and whether anything was ever heard from it. */
  listen(): Partial<Record<Track, { level: number; heard: boolean; isNow: boolean }>> {
    const now = performance.now();
    for (const lane of this.lanes) {
      lane.analyser.getFloatTimeDomainData(lane.samples);
      const { samples } = lane;
      const loudness = (part: Float32Array) =>
        Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / part.length);
      // The short end moves the level. All of it counts as heard, also when this runs seldom.
      const recent = loudness(samples.subarray(samples.length - 2048));
      let loudest = recent;
      for (let at = 0; at + 4096 <= samples.length; at += 4096) {
        loudest = Math.max(loudest, loudness(samples.subarray(at, at + 4096)));
      }
      if (loudest > HEARD_LEVEL) lane.heardAt = now;
      lane.level = shown(recent);
    }
    return Object.fromEntries(
      this.lanes.map(({ track, level, heardAt }) => [
        track,
        { level, heard: heardAt !== null, isNow: heardAt !== null && now - heardAt < NOW_MS },
      ]),
    );
  }
  /** The operating system or a key on the headset has turned the microphone off. */
  get isMicMuted() {
    const mic = this.lanes.find((lane) => lane.track === 'mic');
    return mic?.stream.getAudioTracks().every((track) => track.muted || !track.enabled) ?? false;
  }

  start(): void {
    if (this.since !== null || this.isOver) return;
    this.since = performance.now();
    void this.context.resume();
    for (const lane of this.lanes) this.begin(lane);
  }

  async pause(): Promise<void> {
    if (this.since === null) return;
    for (const lane of this.lanes) this.close(lane);
    this.before = this.ms;
    this.since = null;
    await this.saved();
  }

  /** After sharing stopped or a headset was unplugged: the same side from a new source. */
  replace(track: Track, stream: MediaStream): void {
    const lane = this.lanes.find((each) => each.track === track);
    if (lane) {
      this.close(lane);
      stopAll(lane.stream);
    }
    this.addLane(track, stream);
    if (this.since !== null) this.begin(this.lanes.find((each) => each.track === track) as Lane);
  }

  async stop(): Promise<void> {
    await this.pause();
    this.isOver = true;
    for (const lane of this.lanes) stopAll(lane.stream);
    await this.context.close().catch(() => undefined);
    await this.saved();
  }

  private async saved() {
    while (this.saving.size > 0) await Promise.all(this.saving);
  }

  private begin(lane: Lane): void {
    const recorder = new MediaRecorder(lane.stream, {
      mimeType: FORMAT,
      audioBitsPerSecond: BITS_PER_SECOND,
    });
    const run: Run = { recorder, seq: null, startMs: this.ms, parts: [], isClosing: false };
    lane.run = run;
    recorder.ondataavailable = ({ data }) => {
      if (data.size > 0) {
        run.parts.push(data);
        run.seq ??= lane.nextSeq++;
      }
      if (recorder.state === 'inactive') return;
      this.keep(lane, run, true);
      this.options.onEvent('tick');
      if (!run.isClosing && this.ms - run.startMs >= PIECE_MS - HAND_OVER_MS / 2) {
        // One piece before the limit, so the one that the end closes still fits.
        if (lane.nextSeq >= LIMITS.maxChunksPerTrack - 1) return this.options.onEvent('limit');
        // The new run starts first, so that no sound falls between two pieces.
        this.begin(lane);
        this.end(run);
      }
    };
    let done: () => void = () => undefined;
    const isDone = new Promise<void>((resolve) => (done = resolve));
    this.track(isDone);
    recorder.onstop = () => {
      this.keep(lane, run, false);
      this.options.onEvent('piece');
      done();
    };
    recorder.onerror = () => {
      if (recorder.state === 'inactive') done();
    };
    recorder.start(HAND_OVER_MS);
  }

  private end(run: Run): void {
    run.isClosing = true;
    if (run.recorder.state !== 'inactive') run.recorder.stop();
  }
  private close(lane: Lane): void {
    if (lane.run) this.end(lane.run);
    lane.run = null;
  }

  private track(work: Promise<void>): void {
    this.saving.add(work);
    void work.finally(() => this.saving.delete(work));
  }

  /** On the device after every hand-over, so that a closed tab loses seconds and not minutes. */
  private keep(lane: Lane, run: Run, isGrowing: boolean): void {
    const { seq, startMs } = run;
    if (seq === null) return;
    const { clientSessionId, store } = this.options;
    const nowMs = this.ms;
    const durationMs = Math.min(LIMITS.maxChunkDurationMs, Math.max(1, nowMs - startMs));
    const parts = [...run.parts];
    const counts = this.counts;
    const work = async () => {
      const bytes = await new Blob(parts).arrayBuffer();
      // A growing copy that was slow must not land on top of the finished piece.
      if (isGrowing && run.recorder.state === 'inactive') return;
      await store.putPiece({
        key: pieceKey(clientSessionId, lane.track, seq),
        clientSessionId,
        track: lane.track,
        seq,
        startMs,
        durationMs,
        bytes,
        isGrowing,
      });
      await store.change(clientSessionId, (now) => ({
        lastAtMs: Math.max(now.lastAtMs, nowMs),
        counts: { ...now.counts, ...counts },
      }));
    };
    this.track(work().catch(() => undefined));
  }
}

export type Reason = FinishRequest['reason'];
