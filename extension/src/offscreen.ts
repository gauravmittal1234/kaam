/**
 * The offscreen document: the only place audio exists. It records, keeps chunks in IndexedDB and
 * sends them to Rolish. It outlives the service worker, which is why the recording lives here.
 */
import { RolishApi } from './api';
import { IdbChunkStore } from './chunk-store';
import { CHUNK_SECONDS, ROLISH_ORIGIN } from './config';
import { sha256Hex } from './consent';
import { CHUNK_MIME, LIMITS } from './contract';
import type { OffscreenCommand, OffscreenEvent, OffscreenReply } from './messages';
import { SessionRecorder, type MediaRecorderLike, type StreamLike } from './recorder';
import { ChunkUploader } from './uploader';

let token: string | null = null;
let recorder: SessionRecorder | null = null;
let discarding = false;

const store = new IdbChunkStore();
const api = new RolishApi({ origin: ROLISH_ORIGIN, getToken: async () => token });

function emit(event: OffscreenEvent): void {
  chrome.runtime.sendMessage(event).catch(() => undefined);
}

const uploader = new ChunkUploader({
  store,
  api,
  onEvent: (event) => {
    if (event.type === 'drained') emit({ type: 'drained' });
    if (event.type !== 'retrying') emit({ type: 'progress', stats: uploader.stats() });
  },
});

class BrowserStream implements StreamLike {
  constructor(readonly stream: MediaStream) {}
  stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
  }
  onEnded(handler: () => void): void {
    for (const track of this.stream.getAudioTracks())
      track.addEventListener('ended', handler, { once: true });
  }
}

class BrowserRecorder implements MediaRecorderLike {
  ondata: ((bytes: ArrayBuffer) => void) | null = null;
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];

  constructor(stream: MediaStream) {
    this.recorder = new MediaRecorder(stream, { mimeType: CHUNK_MIME, audioBitsPerSecond: 32_000 });
    this.recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) this.parts.push(event.data);
    });
    const done = () => {
      void new Blob(this.parts, { type: CHUNK_MIME })
        .arrayBuffer()
        .catch(() => new ArrayBuffer(0))
        .then((bytes) => this.ondata?.(bytes));
    };
    this.recorder.addEventListener('stop', done, { once: true });
  }
  start(): void {
    this.recorder.start();
  }
  stop(): void {
    if (this.recorder.state === 'inactive') this.ondata?.(new ArrayBuffer(0));
    else this.recorder.stop();
  }
}

function newRecorder(): SessionRecorder {
  return new SessionRecorder({
    getTabStream: async (streamId) => {
      // Chrome's own constraint names for capturing a tab by stream id.
      const constraints = {
        audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
        video: false,
      } as unknown as MediaStreamConstraints;
      return new BrowserStream(await navigator.mediaDevices.getUserMedia(constraints));
    },
    getMicStream: async () =>
      new BrowserStream(
        await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        }),
      ),
    createRecorder: (stream) => new BrowserRecorder((stream as BrowserStream).stream),
    playThrough: (stream) => {
      const context = new AudioContext();
      context
        .createMediaStreamSource((stream as BrowserStream).stream)
        .connect(context.destination);
      return () => void context.close();
    },
    now: () => Date.now(),
    every: (ms, fn) => {
      const id = setInterval(fn, ms);
      return () => clearInterval(id);
    },
    hash: (bytes) => sha256Hex(bytes),
    onChunk: async (chunk) => {
      if (discarding) return;
      await uploader.enqueue(chunk);
      emit({ type: 'recorded', track: chunk.track, chunkCount: chunk.seq + 1 });
    },
    onEnded: (reason) => emit({ type: 'ended', reason }),
  });
}

async function handle(command: OffscreenCommand): Promise<OffscreenReply> {
  switch (command.type) {
    case 'offscreen/start': {
      if (recorder) return { ok: false, error: 'already recording' };
      token = command.token;
      discarding = false;
      const next = newRecorder();
      await next.start({
        sessionId: command.sessionId,
        mode: command.mode,
        streamId: command.streamId,
        chunkMs: CHUNK_SECONDS * 1000,
        startedAtMs: command.startedAtMs,
        maxChunksPerTrack: LIMITS.maxChunksPerTrack,
      });
      recorder = next;
      return { ok: true };
    }
    case 'offscreen/pause':
      await recorder?.pause();
      return { ok: true };
    case 'offscreen/resume':
      if (!recorder) return { ok: false, error: 'not recording' };
      await recorder.resume();
      return { ok: true };
    case 'offscreen/stop': {
      if (!recorder) return { ok: false, error: 'not recording' };
      const tracks = await recorder.stop();
      recorder = null;
      uploader.resume();
      return { ok: true, tracks, pending: (await store.list()).length };
    }
    case 'offscreen/drain': {
      token = command.token;
      const pending = (await store.list()).length;
      uploader.resume();
      return { ok: true, pending };
    }
    case 'offscreen/pending':
      return { ok: true, pending: (await store.list()).length };
    case 'offscreen/abort': {
      discarding = true;
      uploader.halt();
      await recorder?.stop();
      recorder = null;
      await uploader.whenIdle();
      await store.clear();
      token = null;
      return { ok: true };
    }
  }
}

chrome.runtime.onMessage.addListener(
  (message: { target?: string } & OffscreenCommand, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.target !== 'offscreen') return false;
    handle(message).then(sendResponse, (error: unknown) =>
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.name : 'failed',
      } satisfies OffscreenReply),
    );
    return true;
  },
);
