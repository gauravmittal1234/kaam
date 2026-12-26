import { beforeEach, describe, expect, it } from 'vitest';
import type { LocalChunk } from '../src/chunk-store';
import { LIMITS } from '../src/contract';
import {
  SessionRecorder,
  type MediaRecorderLike,
  type RecorderDeps,
  type StreamLike,
} from '../src/recorder';

class FakeStream implements StreamLike {
  stopped = false;
  private endedHandlers: (() => void)[] = [];
  constructor(readonly label: string) {}
  stop() {
    this.stopped = true;
  }
  onEnded(handler: () => void) {
    this.endedHandlers.push(handler);
  }
  end() {
    for (const h of this.endedHandlers) h();
  }
}

let log: string[];
let recorders: FakeRecorder[];

class FakeRecorder implements MediaRecorderLike {
  state: 'inactive' | 'recording' = 'inactive';
  ondata: ((bytes: ArrayBuffer) => void) | null = null;
  payload = 'audio';
  constructor(readonly stream: FakeStream) {
    recorders.push(this);
  }
  start() {
    this.state = 'recording';
    log.push(`start:${this.stream.label}`);
  }
  stop() {
    this.state = 'inactive';
    log.push(`stop:${this.stream.label}`);
    const bytes = new TextEncoder().encode(this.payload);
    queueMicrotask(() => this.ondata?.(bytes.buffer as ArrayBuffer));
  }
}

let clock: number;
let tick: (() => void) | null;
let chunks: LocalChunk[];
let ended: string[];
let tab: FakeStream;
let mic: FakeStream;
let tabRequests: string[];
let playing: FakeStream[];
let micFails: boolean;

function deps(): RecorderDeps {
  return {
    getTabStream: async (streamId) => {
      tabRequests.push(streamId);
      return tab;
    },
    getMicStream: async () => {
      if (micFails) throw new Error('NotAllowedError');
      return mic;
    },
    createRecorder: (stream) => new FakeRecorder(stream as FakeStream),
    playThrough: (stream) => {
      playing.push(stream as FakeStream);
      return () => {
        playing = playing.filter((s) => s !== stream);
      };
    },
    now: () => clock,
    every: (_ms, fn) => {
      tick = fn;
      return () => {
        tick = null;
      };
    },
    hash: async () => 'f'.repeat(64),
    onChunk: async (c) => {
      chunks.push(c);
    },
    onEnded: (reason) => ended.push(reason),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  log = [];
  recorders = [];
  clock = 1_000_000;
  tick = null;
  chunks = [];
  ended = [];
  tab = new FakeStream('tab');
  mic = new FakeStream('mic');
  tabRequests = [];
  playing = [];
  micFails = false;
});

const start = (mode: 'everyone' | 'mic_only', maxChunksPerTrack = 480) =>
  new SessionRecorder(deps()).start({
    sessionId: 'ses_1',
    mode,
    streamId: mode === 'everyone' ? 'stream-abc' : null,
    chunkMs: 30_000,
    startedAtMs: clock,
    maxChunksPerTrack,
  });

describe('recorder: what is captured', () => {
  it('records the tab and the microphone as two separately labelled tracks', async () => {
    const rec = await start('everyone');
    clock += 30_000;
    tick?.();
    await settle();
    expect(chunks.map((c) => `${c.track}:${c.seq}`).sort()).toEqual(['mic:0', 'tab:0']);
    expect(tabRequests).toEqual(['stream-abc']);
    await rec.stop();
  });

  it('keeps the tab audible while it is captured, and never plays the microphone back', async () => {
    const rec = await start('everyone');
    expect(playing).toEqual([tab]);
    await rec.stop();
    expect(playing).toEqual([]);
  });

  it('in my-voice-only mode never asks for the tab audio', async () => {
    const rec = await start('mic_only');
    clock += 30_000;
    tick?.();
    await settle();
    await rec.stop();
    expect(tabRequests).toEqual([]);
    expect(playing).toEqual([]);
    expect(new Set(chunks.map((c) => c.track))).toEqual(new Set(['mic']));
  });

  it('refuses everyone mode without a stream id', async () => {
    await expect(
      new SessionRecorder(deps()).start({
        sessionId: 's',
        mode: 'everyone',
        streamId: null,
        chunkMs: 1,
        startedAtMs: 0,
        maxChunksPerTrack: 1,
      }),
    ).rejects.toThrow();
  });

  it('lets go of the tab if the microphone cannot be opened', async () => {
    micFails = true;
    await expect(start('everyone')).rejects.toThrow();
    expect(tab.stopped).toBe(true);
    expect(playing).toEqual([]);
    expect(recorders.length).toBe(0);
  });
});

describe('recorder: chunks', () => {
  it('starts the next chunk before closing the current one, so nothing is missed', async () => {
    const rec = await start('mic_only');
    log = [];
    tick?.();
    expect(log).toEqual(['start:mic', 'stop:mic']);
    await rec.stop();
  });

  it('numbers chunks in order and stamps their place in the session', async () => {
    const rec = await start('mic_only');
    clock += 30_000;
    tick?.();
    await settle();
    clock += 30_000;
    tick?.();
    await settle();
    clock += 5_000;
    const summary = await rec.stop();
    expect(chunks.map((c) => [c.seq, c.startMs, c.durationMs])).toEqual([
      [0, 0, 30_000],
      [1, 30_000, 30_000],
      [2, 60_000, 5_000],
    ]);
    expect(chunks[0]?.sessionId).toBe('ses_1');
    expect(chunks[0]?.sha256).toBe('f'.repeat(64));
    expect(summary).toEqual([{ track: 'mic', chunkCount: 3 }]);
  });

  it('skips an empty recording instead of sending nothing', async () => {
    const rec = await start('mic_only');
    const first = recorders[0];
    if (first) first.payload = '';
    tick?.();
    await settle();
    expect(await rec.stop()).toEqual([{ track: 'mic', chunkCount: 1 }]);
    expect(chunks.map((c) => c.seq)).toEqual([0]);
  });

  it('stops by itself at the chunk limit', async () => {
    const rec = await start('mic_only', 2);
    tick?.();
    await settle();
    tick?.();
    await settle();
    expect(ended).toEqual(['limit']);
    await rec.stop();
  });
});

describe('recorder: pause and stop', () => {
  it('pause closes the current chunk and records nothing until resume', async () => {
    const rec = await start('everyone');
    clock += 10_000;
    await rec.pause();
    expect(recorders.every((r) => r.state === 'inactive')).toBe(true);
    expect(chunks.length).toBe(2);
    expect(tick).toBeNull();
    expect(playing).toEqual([tab]); // the candidate still hears the call

    clock += 60_000;
    await rec.resume();
    clock += 4_000;
    await rec.stop();
    const micChunks = chunks.filter((c) => c.track === 'mic');
    expect(micChunks.map((c) => [c.seq, c.startMs, c.durationMs])).toEqual([
      [0, 0, 10_000],
      [1, 70_000, 4_000],
    ]);
  });

  it('never claims a length the server refuses, even if the computer slept', async () => {
    const rec = await start('mic_only');
    clock += 15 * 60_000;
    await rec.stop();
    expect(chunks.map((c) => c.durationMs)).toEqual([LIMITS.maxChunkDurationMs]);
  });

  it('stop hands over the last chunk and lets go of every stream', async () => {
    const rec = await start('everyone');
    clock += 3_000;
    const summary = await rec.stop();
    expect(chunks.length).toBe(2);
    expect(tab.stopped && mic.stopped).toBe(true);
    expect(summary).toEqual([
      { track: 'tab', chunkCount: 1 },
      { track: 'mic', chunkCount: 1 },
    ]);
  });

  it('reports when the tab audio ends (the tab was closed)', async () => {
    const rec = await start('everyone');
    tab.end();
    expect(ended).toEqual(['tab_closed']);
    await rec.stop();
  });

  it('a second stop is harmless', async () => {
    const rec = await start('mic_only');
    await rec.stop();
    await rec.stop();
    expect(chunks.length).toBe(1);
  });
});
