import type { FinishRequest, Track } from '../contract';
import type { MarkInput, PageSessionRequest } from '../page-contract';

/**
 * What a recording page keeps on the device until Rolish has it: the pieces of sound, the notes
 * typed during the call and how the recording ended. A piece is written here before it is sent
 * and removed when the server has confirmed it, so a lost connection or a closed tab loses at
 * most the last few seconds. When the device refuses to keep more, memory stands in.
 */

export interface KeptSession {
  clientSessionId: string;
  /** Whose it is. Somebody else who signs in on this device never sees it. */
  person: number;
  /** The server's name for it. */
  sessionId: string;
  request: PageSessionRequest;
  title: string;
  startedAtMs: number;
  /** When the last sound was kept, to say where a broken recording stopped. */
  lastAtMs: number;
  /** Set when it is over. It is sent once every piece has gone. */
  finish: Omit<FinishRequest, 'tracks'> | null;
  /** Pieces the server will never take. */
  lost: { track: Track; seq: number }[];
  /** How many pieces each track has had, sent or not. */
  counts: Partial<Record<Track, number>>;
}

export interface KeptPiece {
  key: string;
  clientSessionId: string;
  track: Track;
  seq: number;
  startMs: number;
  durationMs: number;
  bytes: ArrayBuffer;
  /** Still being recorded: kept in case the page closes, not to be sent yet. */
  isGrowing: boolean;
}

export interface KeptMark extends MarkInput {
  clientSessionId: string;
}

export const pieceKey = (clientSessionId: string, track: Track, seq: number) =>
  `${clientSessionId}:${track}:${String(seq).padStart(4, '0')}`;

export interface RecordingStore {
  sessions(person: number): Promise<KeptSession[]>;
  putSession(session: KeptSession): Promise<void>;
  /** Change some of it, if it is still there. */
  change(clientSessionId: string, part: (now: KeptSession) => Partial<KeptSession>): Promise<void>;
  pieces(clientSessionId: string): Promise<KeptPiece[]>;
  putPiece(piece: KeptPiece): Promise<void>;
  deletePiece(key: string): Promise<void>;
  marks(clientSessionId: string): Promise<KeptMark[]>;
  putMark(mark: KeptMark): Promise<void>;
  deleteMark(clientMarkId: string): Promise<void>;
  /** The recording and everything kept for it. */
  forget(clientSessionId: string): Promise<void>;
}

const byKey = (a: KeptPiece, b: KeptPiece) =>
  a.seq - b.seq || (a.track === b.track ? 0 : a.track === 'tab' ? -1 : 1);

export class MemoryStore implements RecordingStore {
  private readonly held = {
    sessions: new Map<string, KeptSession>(),
    pieces: new Map<string, KeptPiece>(),
    marks: new Map<string, KeptMark>(),
  };
  async sessions(person: number) {
    return [...this.held.sessions.values()].filter((each) => each.person === person);
  }
  async putSession(session: KeptSession) {
    this.held.sessions.set(session.clientSessionId, session);
  }
  async change(id: string, part: (now: KeptSession) => Partial<KeptSession>) {
    const now = this.held.sessions.get(id);
    if (now) this.held.sessions.set(id, { ...now, ...part(now) });
  }
  async pieces(id: string) {
    return [...this.held.pieces.values()].filter((each) => each.clientSessionId === id).sort(byKey);
  }
  async putPiece(piece: KeptPiece) {
    this.held.pieces.set(piece.key, piece);
  }
  async deletePiece(key: string) {
    this.held.pieces.delete(key);
  }
  async marks(id: string) {
    return [...this.held.marks.values()].filter((each) => each.clientSessionId === id);
  }
  async putMark(mark: KeptMark) {
    this.held.marks.set(mark.clientMarkId, mark);
  }
  async deleteMark(id: string) {
    this.held.marks.delete(id);
  }
  async forget(id: string) {
    this.held.sessions.delete(id);
    for (const each of await this.pieces(id)) this.held.pieces.delete(each.key);
    for (const each of await this.marks(id)) this.held.marks.delete(each.clientMarkId);
  }
}

const NAME = 'rolish-page-recorder';

function opened(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('sessions', { keyPath: 'clientSessionId' });
      db.createObjectStore('pieces', { keyPath: 'key' }).createIndex('session', 'clientSessionId');
      db.createObjectStore('marks', { keyPath: 'clientMarkId' }).createIndex(
        'session',
        'clientSessionId',
      );
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Not opened.'));
    request.onblocked = () => reject(new Error('Blocked.'));
  });
}

type StoreName = 'sessions' | 'pieces' | 'marks';

/** On the device. `onFull` is told when it takes no more; from then on memory holds the rest. */
export class DeviceStore implements RecordingStore {
  private readonly spare = new MemoryStore();
  private db: Promise<IDBDatabase> | null = null;
  constructor(private readonly onFull: () => void) {}

  private async run<T>(
    name: StoreName,
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T | undefined> {
    this.db ??= opened();
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const request = work(tx.objectStore(name));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Not kept.'));
    });
  }
  private async read<T>(name: StoreName, work: (store: IDBObjectStore) => IDBRequest<T[]>) {
    try {
      return (await this.run(name, 'readonly', work)) ?? [];
    } catch {
      return [];
    }
  }
  /** Write on the device, or hold it in memory. */
  private async write(name: StoreName, value: unknown, spare: () => Promise<void>) {
    try {
      await this.run(name, 'readwrite', (store) => store.put(value) as IDBRequest<unknown>);
    } catch {
      this.onFull();
      await spare();
    }
  }
  private async drop(name: StoreName, key: string) {
    await this.run(name, 'readwrite', (store) => store.delete(key)).catch(() => undefined);
  }

  /** Everything on this device, whoever's: only to throw away what is too old to send. */
  everybody(): Promise<KeptSession[]> {
    return this.read<KeptSession>('sessions', (store) => store.getAll());
  }
  async sessions(person: number) {
    const spare = await this.spare.sessions(person);
    const spared = new Set(spare.map((each) => each.clientSessionId));
    const kept = await this.everybody();
    return [...kept.filter((each) => !spared.has(each.clientSessionId)), ...spare].filter(
      (each) => each.person === person,
    );
  }
  putSession(session: KeptSession) {
    return this.write('sessions', session, () => this.spare.putSession(session));
  }
  async change(id: string, part: (now: KeptSession) => Partial<KeptSession>) {
    await this.spare.change(id, part);
    // Read and written in one transaction: two changes at once must both stay.
    await this.run('sessions', 'readwrite', (store) => {
      const request = store.get(id) as IDBRequest<KeptSession | undefined>;
      request.onsuccess = () => {
        if (request.result) store.put({ ...request.result, ...part(request.result) });
      };
    }).catch(() => undefined);
  }
  async pieces(id: string) {
    const kept = await this.read<KeptPiece>('pieces', (store) => store.index('session').getAll(id));
    const spare = await this.spare.pieces(id);
    const spared = new Set(spare.map((each) => each.key));
    return [...kept.filter((each) => !spared.has(each.key)), ...spare].sort(byKey);
  }
  putPiece(piece: KeptPiece) {
    return this.write('pieces', piece, () => this.spare.putPiece(piece));
  }
  async deletePiece(key: string) {
    await this.spare.deletePiece(key);
    await this.drop('pieces', key);
  }
  async marks(id: string) {
    const kept = await this.read<KeptMark>('marks', (store) => store.index('session').getAll(id));
    return [...kept, ...(await this.spare.marks(id))];
  }
  putMark(mark: KeptMark) {
    return this.write('marks', mark, () => this.spare.putMark(mark));
  }
  async deleteMark(id: string) {
    await this.spare.deleteMark(id);
    await this.drop('marks', id);
  }
  async forget(id: string) {
    for (const each of await this.pieces(id)) await this.deletePiece(each.key);
    for (const each of await this.marks(id)) await this.deleteMark(each.clientMarkId);
    await this.spare.forget(id);
    await this.drop('sessions', id);
  }
}
