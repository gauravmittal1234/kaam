import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RolishApi } from '../src/api';
import { IdbChunkStore, MemoryChunkStore } from '../src/chunk-store';
import { idempotencyKey } from '../src/contract';
import { backoffDelay, ChunkUploader, type UploaderEvent } from '../src/uploader';
import { ACCOUNT_LABEL, chunk, INTERVIEWS, PAIRING_CODE, sessionRequest } from './fixtures';
import { startMockServer, type MockServer } from './mock-server';

let server: MockServer;
let api: RolishApi;
let token: string | null;
let sessionId: string;
let delays: number[];
let events: UploaderEvent[];

const sleep = async (ms: number) => {
  delays.push(ms);
};

function uploader(store = new MemoryChunkStore(), client: Pick<RolishApi, 'uploadChunk'> = api) {
  return new ChunkUploader({
    store,
    api: client,
    sleep,
    random: () => 0.5,
    onEvent: (e) => events.push(e),
  });
}

beforeEach(async () => {
  server = await startMockServer({
    pairingCodes: { [PAIRING_CODE]: ACCOUNT_LABEL },
    interviews: INTERVIEWS,
    maxChunkBytes: 1000,
  });
  token = null;
  api = new RolishApi({ origin: server.origin, getToken: async () => token });
  token = (await api.pair(PAIRING_CODE, 'test')).token;
  sessionId = (await api.createSession(sessionRequest())).sessionId;
  delays = [];
  events = [];
});
afterEach(() => server.close());

const arrivals = () => server.sessions.get(sessionId)?.arrivals ?? [];
const key = (track: 'tab' | 'mic', seq: number) => idempotencyKey(sessionId, track, seq);

describe('uploader: ordering', () => {
  it('sends chunks oldest first, tab before mic, whatever order they were queued in', async () => {
    const store = new MemoryChunkStore();
    for (const [t, s] of [
      ['mic', 1],
      ['tab', 1],
      ['mic', 0],
      ['tab', 0],
    ] as const)
      await store.put(chunk(sessionId, t, s));
    const up = uploader(store);
    up.resume();
    await up.whenIdle();
    expect(arrivals()).toEqual([key('tab', 0), key('mic', 0), key('tab', 1), key('mic', 1)]);
  });

  it('never sends a later chunk while an earlier one is still failing', async () => {
    server.failChunks(3, 503);
    const up = uploader();
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.enqueue(chunk(sessionId, 'tab', 1));
    await up.whenIdle();
    expect(arrivals()).toEqual([key('tab', 0), key('tab', 1)]);
  });
});

describe('uploader: retry', () => {
  it('retries a failed upload with growing waits and then succeeds', async () => {
    server.failChunks(3, 500);
    const up = uploader();
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.whenIdle();
    expect(delays).toEqual([1000, 2000, 4000]);
    expect(arrivals()).toEqual([key('tab', 0)]);
    expect(up.stats()).toMatchObject({ pending: 0, confirmed: 1, lost: [] });
  });

  it('caps the wait and adds jitter', () => {
    expect(backoffDelay(1, () => 0.5)).toBe(1000);
    expect(backoffDelay(4, () => 0.5)).toBe(8000);
    expect(backoffDelay(30, () => 0.5)).toBe(60_000);
    expect(backoffDelay(1, () => 0)).toBe(750);
    expect(backoffDelay(1, () => 1)).toBe(1250);
  });

  it('keeps retrying when the network is down, without losing the chunk', async () => {
    let calls = 0;
    const flaky = {
      uploadChunk: async (c: Parameters<RolishApi['uploadChunk']>[0]) => {
        calls += 1;
        if (calls <= 5)
          return new RolishApi({
            origin: 'http://127.0.0.1:9',
            getToken: async () => 't',
          }).uploadChunk(c);
        return api.uploadChunk(c);
      },
    };
    const up = uploader(new MemoryChunkStore(), flaky);
    await up.enqueue(chunk(sessionId, 'mic', 0));
    await up.whenIdle();
    expect(delays.length).toBe(5);
    expect(arrivals()).toEqual([key('mic', 0)]);
  });
});

describe('uploader: idempotency', () => {
  it('sends the same key again when the reply was lost, and the server keeps one copy', async () => {
    server.storeThenDrop(1);
    const up = uploader();
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.whenIdle();
    const puts = server.requests.filter((r) => r.method === 'PUT');
    expect(puts.length).toBe(2);
    expect(puts[0]?.path).toBe(puts[1]?.path);
    expect(server.sessions.get(sessionId)?.chunks.size).toBe(1);
    expect(up.stats()).toMatchObject({ pending: 0, confirmed: 1 });
  });
});

describe('uploader: delete on confirm', () => {
  it('removes a chunk from this computer as soon as the server confirms it', async () => {
    const store = new MemoryChunkStore();
    const up = uploader(store);
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.whenIdle();
    expect(await store.list()).toEqual([]);
  });

  it('keeps the chunk on this computer while the server has not confirmed it', async () => {
    server.failChunks(1000, 503);
    const store = new MemoryChunkStore();
    const up = uploader(store);
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await new Promise((r) => setTimeout(r, 50));
    up.halt();
    await up.whenIdle();
    expect((await store.list()).length).toBe(1);
    expect(arrivals()).toEqual([]);
  });

  it('drops a chunk the server will never accept and reports it as lost', async () => {
    const big = chunk(sessionId, 'tab', 0, 'x'.repeat(2000));
    const store = new MemoryChunkStore();
    const up = uploader(store);
    await up.enqueue(big);
    await up.enqueue(chunk(sessionId, 'tab', 1));
    await up.whenIdle();
    expect(await store.list()).toEqual([]);
    expect(up.stats().lost).toEqual([{ track: 'tab', seq: 0 }]);
    expect(arrivals()).toEqual([key('tab', 1)]);
    expect(delays).toEqual([]);
  });

  it('stops and keeps the audio when the token is no longer accepted', async () => {
    const store = new MemoryChunkStore();
    const up = uploader(store);
    token = 'revoked-token';
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.whenIdle();
    expect((await store.list()).length).toBe(1);
    expect(up.stats().blocked).toBe('unauthorised');
    expect(events).toContainEqual({ type: 'blocked', reason: 'unauthorised' });
  });
});

describe('uploader: resume after a restart', () => {
  it('a new uploader finds the chunks the old one left on disk and sends them in order', async () => {
    const disk = new IDBFactory();
    server.failChunks(1000, 503);
    const first = new ChunkUploader({
      store: new IdbChunkStore(disk),
      api,
      sleep,
      random: () => 0.5,
    });
    await first.enqueue(chunk(sessionId, 'tab', 0));
    await first.enqueue(chunk(sessionId, 'mic', 0));
    await first.enqueue(chunk(sessionId, 'tab', 1));
    await new Promise((r) => setTimeout(r, 30));
    first.halt(); // the process dies here
    await first.whenIdle();
    expect(arrivals()).toEqual([]);

    server.failChunks(0, 503);
    const store = new IdbChunkStore(disk);
    expect((await store.list()).length).toBe(3);
    const second = new ChunkUploader({ store, api, sleep, random: () => 0.5 });
    second.resume();
    await second.whenIdle();
    expect(arrivals()).toEqual([key('tab', 0), key('mic', 0), key('tab', 1)]);
    expect(await store.list()).toEqual([]);
  });

  it('clearing the store deletes everything that was waiting', async () => {
    const store = new IdbChunkStore(new IDBFactory());
    await store.put(chunk(sessionId, 'tab', 0));
    await store.put(chunk(sessionId, 'mic', 0));
    await store.clear();
    expect(await store.list()).toEqual([]);
  });
});

describe('uploader: progress', () => {
  it('reports each confirmed chunk and when it has nothing left', async () => {
    const up = uploader();
    await up.enqueue(chunk(sessionId, 'tab', 0));
    await up.whenIdle();
    expect(events).toEqual([{ type: 'confirmed', track: 'tab', seq: 0 }, { type: 'drained' }]);
  });
});

describe('uploader: stopping and starting', () => {
  it('halt ends the wait before the next try, so a delete does not hang', async () => {
    const store = new MemoryChunkStore();
    await store.put(chunk(sessionId, 'mic', 0));
    const up = new ChunkUploader({
      store,
      api: { uploadChunk: () => Promise.reject(new Error('offline')) },
      sleep: () => new Promise(() => undefined), // a minute that never passes
      onEvent: (event) => events.push(event),
    });
    up.resume();
    await expect.poll(() => events.at(-1)?.type).toBe('retrying');
    up.halt();
    await up.whenIdle();
    expect((await store.list()).length).toBe(1);
  });

  it('sends a piece saved in the moment the last one was found to be sent', async () => {
    const store = new MemoryChunkStore();
    const up = uploader(store);
    const list = store.list.bind(store);
    let late = true;
    store.list = async () => {
      const found = await list();
      if (late) {
        late = false;
        await up.enqueue(chunk(sessionId, 'mic', 0)); // after the look, before the answer
      }
      return found;
    };
    up.resume();
    await up.whenIdle();
    expect(arrivals()).toEqual([key('mic', 0)]);
  });
});
