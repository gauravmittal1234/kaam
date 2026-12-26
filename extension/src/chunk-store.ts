import type { Track } from './contract';

/** One recorded piece of audio waiting on this computer to be sent. */
export interface LocalChunk {
  sessionId: string;
  track: Track;
  seq: number;
  /** Milliseconds from the start of the session to the start of this chunk. */
  startMs: number;
  durationMs: number;
  sha256: string;
  bytes: ArrayBuffer;
}

export function chunkKey(c: Pick<LocalChunk, 'sessionId' | 'track' | 'seq'>): string {
  return `${c.sessionId}:${c.track}:${c.seq}`;
}

/** Oldest first; on a tie the tab track goes before the microphone. */
export function uploadOrder(a: LocalChunk, b: LocalChunk): number {
  return a.seq - b.seq || (a.track === b.track ? 0 : a.track === 'tab' ? -1 : 1);
}

export interface ChunkStore {
  put(chunk: LocalChunk): Promise<void>;
  /** Every waiting chunk, in upload order. */
  list(): Promise<LocalChunk[]>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

export class MemoryChunkStore implements ChunkStore {
  private readonly chunks = new Map<string, LocalChunk>();
  async put(chunk: LocalChunk): Promise<void> {
    this.chunks.set(chunkKey(chunk), chunk);
  }
  async list(): Promise<LocalChunk[]> {
    return [...this.chunks.values()].sort(uploadOrder);
  }
  async delete(key: string): Promise<void> {
    this.chunks.delete(key);
  }
  async clear(): Promise<void> {
    this.chunks.clear();
  }
}

export const CHUNK_DB_NAME = 'rolish-notetaker';
const STORE = 'chunks';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** Chunks on disk, so a crash or a closed browser loses at most the chunk being recorded. */
export class IdbChunkStore implements ChunkStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = this.factory.open(CHUNK_DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened'));
    });
    return this.db;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(STORE, mode).objectStore(STORE);
  }

  async put(chunk: LocalChunk): Promise<void> {
    await request((await this.store('readwrite')).put(chunk, chunkKey(chunk)));
  }
  async list(): Promise<LocalChunk[]> {
    const all = await request<LocalChunk[]>((await this.store('readonly')).getAll());
    return all.sort(uploadOrder);
  }
  async delete(key: string): Promise<void> {
    await request((await this.store('readwrite')).delete(key));
  }
  async clear(): Promise<void> {
    await request((await this.store('readwrite')).clear());
  }
}
