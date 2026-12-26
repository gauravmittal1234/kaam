import type { LocalChunk } from './chunk-store';
import type { CaptureMode } from './consent';
import { LIMITS, type Track } from './contract';

/** The little of MediaStream the recorder needs; lets tests stand in for the browser. */
export interface StreamLike {
  /** Stop every track, releasing the tab or the microphone. */
  stop(): void;
  onEnded(handler: () => void): void;
}

/** One MediaRecorder run. `ondata` is called exactly once after `stop()`, with all the audio. */
export interface MediaRecorderLike {
  start(): void;
  stop(): void;
  ondata: ((bytes: ArrayBuffer) => void) | null;
}

export type EndReason = 'tab_closed' | 'mic_lost' | 'limit';

export interface RecorderDeps {
  getTabStream(streamId: string): Promise<StreamLike>;
  getMicStream(): Promise<StreamLike>;
  createRecorder(stream: StreamLike): MediaRecorderLike;
  /** Route a captured stream to the speakers. Returns a function that undoes it. */
  playThrough(stream: StreamLike): () => void;
  now(): number;
  /** Call `fn` every `ms`. Returns a function that cancels it. */
  every(ms: number, fn: () => void): () => void;
  hash(bytes: ArrayBuffer): Promise<string>;
  onChunk(chunk: LocalChunk): Promise<void>;
  /** Capture cannot go on; the owner should stop the session. */
  onEnded(reason: EndReason): void;
}

export interface RecorderStart {
  sessionId: string;
  mode: CaptureMode;
  /** From `chrome.tabCapture.getMediaStreamId`. Null in my-voice-only mode. */
  streamId: string | null;
  chunkMs: number;
  /** Wall-clock time the session started; chunk offsets are measured from it. */
  startedAtMs: number;
  maxChunksPerTrack: number;
}

export type TrackSummary = { track: Track; chunkCount: number };

interface Lane {
  track: Track;
  stream: StreamLike;
  current: { recorder: MediaRecorderLike; startedAt: number } | null;
  nextSeq: number;
}

/**
 * Records one interview. Each track (tab = the others, mic = the candidate) has its own series
 * of chunks; every chunk is a complete file made by one MediaRecorder run.
 */
export class SessionRecorder {
  private lanes: Lane[] = [];
  private config: RecorderStart | null = null;
  private cancelTimer: (() => void) | null = null;
  private stopPlayback: (() => void) | null = null;
  private flushes: Promise<void>[] = [];
  private stopped = false;
  private limitReported = false;

  constructor(private readonly deps: RecorderDeps) {}

  async start(config: RecorderStart): Promise<this> {
    if (config.mode === 'everyone' && !config.streamId) {
      throw new Error('Recording everyone needs the tab audio.');
    }
    this.config = config;

    let tab: StreamLike | null = null;
    if (config.mode === 'everyone' && config.streamId) {
      tab = await this.deps.getTabStream(config.streamId);
    }
    let mic: StreamLike;
    try {
      mic = await this.deps.getMicStream();
    } catch (error) {
      tab?.stop();
      throw error;
    }

    if (tab) {
      // Capturing a tab mutes it for the user unless we play it back ourselves.
      this.stopPlayback = this.deps.playThrough(tab);
      tab.onEnded(() => this.deps.onEnded('tab_closed'));
      this.lanes.push({ track: 'tab', stream: tab, current: null, nextSeq: 0 });
    }
    mic.onEnded(() => this.deps.onEnded('mic_lost'));
    this.lanes.push({ track: 'mic', stream: mic, current: null, nextSeq: 0 });

    this.beginAll();
    return this;
  }

  /** Close the current chunk and record nothing until `resume`. The call stays audible. */
  async pause(): Promise<void> {
    if (this.stopped) return;
    this.cancelTimer?.();
    this.cancelTimer = null;
    for (const lane of this.lanes) this.end(lane);
    await this.settle();
  }

  async resume(): Promise<void> {
    if (this.stopped || this.cancelTimer) return;
    this.beginAll();
  }

  /** Close the last chunk, hand it over, and let go of the tab and the microphone. */
  async stop(): Promise<TrackSummary[]> {
    if (!this.stopped) {
      this.stopped = true;
      this.cancelTimer?.();
      this.cancelTimer = null;
      for (const lane of this.lanes) this.end(lane);
      await this.settle();
      this.stopPlayback?.();
      this.stopPlayback = null;
      for (const lane of this.lanes) lane.stream.stop();
    }
    return this.lanes.map((lane) => ({ track: lane.track, chunkCount: lane.nextSeq }));
  }

  private beginAll(): void {
    if (!this.config) return;
    for (const lane of this.lanes) this.begin(lane);
    this.cancelTimer = this.deps.every(this.config.chunkMs, () => this.rotate());
  }

  private rotate(): void {
    for (const lane of this.lanes) {
      const old = lane.current;
      this.begin(lane); // the new run starts first, so no sound falls between two chunks
      if (old) this.finish(lane, old);
    }
  }

  private begin(lane: Lane): void {
    const recorder = this.deps.createRecorder(lane.stream);
    recorder.start();
    lane.current = { recorder, startedAt: this.deps.now() };
  }

  private end(lane: Lane): void {
    const run = lane.current;
    lane.current = null;
    if (run) this.finish(lane, run);
  }

  private finish(lane: Lane, run: { recorder: MediaRecorderLike; startedAt: number }): void {
    const config = this.config;
    if (!config) return;
    const stoppedAt = this.deps.now();
    this.flushes.push(
      new Promise<void>((resolve) => {
        run.recorder.ondata = (bytes) => {
          if (bytes.byteLength === 0) return resolve();
          const seq = lane.nextSeq++;
          void this.deps
            .hash(bytes)
            .then((sha256) =>
              this.deps.onChunk({
                sessionId: config.sessionId,
                track: lane.track,
                seq,
                startMs: Math.max(0, run.startedAt - config.startedAtMs),
                // A computer that slept makes a short piece look long, and the server refuses a
                // claim over the limit. How much sound there is, it finds out for itself.
                durationMs: Math.min(
                  LIMITS.maxChunkDurationMs,
                  Math.max(1, stoppedAt - run.startedAt),
                ),
                sha256,
                bytes,
              }),
            )
            .finally(() => {
              // One chunk before the limit, so the chunk closed by the stop still fits.
              if (lane.nextSeq >= config.maxChunksPerTrack - 1 && !this.limitReported) {
                this.limitReported = true;
                this.deps.onEnded('limit');
              }
              resolve();
            });
        };
        run.recorder.stop();
      }),
    );
  }

  private async settle(): Promise<void> {
    const waiting = this.flushes;
    this.flushes = [];
    await Promise.all(waiting);
  }
}
