import { describe, expect, it, vi } from 'vitest';
import { SendError, Sender, waitFor, type Api, type SendState } from './sender';
import { MemoryStore, pieceKey, type KeptPiece, type KeptSession } from './store';

const ID = '7c1f7b1e-0000-4000-8000-000000000001';
const session = (over: Partial<KeptSession> = {}): KeptSession => ({
  clientSessionId: ID,
  person: 1,
  sessionId: 'nts_5',
  request: {} as KeptSession['request'],
  title: 'Interview',
  startedAtMs: 0,
  lastAtMs: 60_000,
  finish: { endedAt: '2026-12-26T10:30:00.000Z', reason: 'stopped' },
  lost: [],
  counts: { mic: 2 },
  ...over,
});
const piece = (seq: number, over: Partial<KeptPiece> = {}): KeptPiece => ({
  key: pieceKey(ID, 'mic', seq),
  clientSessionId: ID,
  track: 'mic',
  seq,
  startMs: seq * 30_000,
  durationMs: 30_000,
  bytes: new ArrayBuffer(4),
  isGrowing: false,
  ...over,
});

async function kept(over: Partial<KeptSession> = {}, pieces = [piece(0), piece(1)]) {
  const store = new MemoryStore();
  await store.putSession(session(over));
  for (const each of pieces) await store.putPiece(each);
  return store;
}
function sending(store: MemoryStore, over: Partial<Api> = {}) {
  const api = {
    create: vi.fn(async () => 'nts_5'),
    piece: vi.fn(async () => undefined),
    mark: vi.fn(async () => undefined),
    finish: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    ...over,
  };
  const states: SendState[] = [];
  const done = vi.fn();
  const sender = new Sender({
    store,
    api,
    person: 1,
    onChange: (state) => states.push(state),
    onFinished: done,
    wait: async () => undefined,
  });
  return { api, states, done, sender };
}

describe('sending what a page recorded', () => {
  it('sends the pieces in order, then the end, and keeps nothing', async () => {
    const store = await kept();
    const { api, done, sender } = sending(store);
    sender.poke();
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(vi.mocked(api.piece).mock.calls.map(([, { seq }]) => seq)).toEqual([0, 1]);
    expect(api.finish).toHaveBeenCalledWith('nts_5', {
      endedAt: '2026-12-26T10:30:00.000Z',
      reason: 'stopped',
      tracks: [{ track: 'mic', chunkCount: 2, lostSeqs: [] }],
    });
    expect(await store.sessions(1)).toEqual([]);
    expect(await store.pieces(ID)).toEqual([]);
  });

  it('keeps a piece until the connection is back', async () => {
    const store = await kept();
    let tries = 0;
    const { done, states, sender } = sending(store, {
      piece: vi.fn(async () => {
        tries += 1;
        if (tries < 3) throw new SendError('network', 'No connection.');
      }),
    });
    sender.poke();
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(tries).toBe(4);
    expect(states).toContain('offline');
  });

  it('counts a piece the server will never take as lost', async () => {
    const store = await kept();
    const { api, done, sender } = sending(store, {
      piece: vi.fn(async (_: KeptSession, { seq }: KeptPiece) => {
        if (seq === 0) throw new SendError('invalid_request', 'Refused.');
      }),
    });
    sender.poke();
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(api.finish).toHaveBeenCalledWith(
      'nts_5',
      expect.objectContaining({ tracks: [{ track: 'mic', chunkCount: 2, lostSeqs: [0] }] }),
    );
  });

  it('stops when the person is signed out, and keeps everything', async () => {
    const store = await kept();
    const { api, states, sender } = sending(store, {
      piece: vi.fn(async () => {
        throw new SendError('unauthorised', 'Sign in again.');
      }),
    });
    sender.poke();
    await vi.waitFor(() => expect(states).toContain('signed_out'));
    expect(api.finish).not.toHaveBeenCalled();
    expect(await store.pieces(ID)).toHaveLength(2);
  });

  it('leaves the piece that still grows, and never touches what another person recorded', async () => {
    const store = await kept({ finish: null }, [piece(0), piece(1, { isGrowing: true })]);
    await store.putSession(session({ clientSessionId: 'other', person: 2 }));
    const { api, states, sender } = sending(store);
    sender.poke();
    await vi.waitFor(() => expect(states).toContain('done'));
    expect(api.piece).toHaveBeenCalledOnce();
    expect(api.finish).not.toHaveBeenCalled();
    expect(await store.sessions(2)).toHaveLength(1);
  });

  it('waits longer each time, up to about half a minute', () => {
    expect(waitFor(1, () => 0.5)).toBe(1000);
    expect(waitFor(4, () => 0.5)).toBe(8000);
    expect(waitFor(20, () => 0.5)).toBe(30_000);
  });
});
