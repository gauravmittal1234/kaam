import { assertSafeStorageKey } from '@/adapters/storage/local-storage';
import type { StoragePort } from '@/ports/storage';

/** File storage held in memory, for tests. Applies the same key rules as the real one. */
export class MemoryStorage implements StoragePort {
  readonly files = new Map<string, Uint8Array>();

  async put(key: string, bytes: Uint8Array): Promise<void> {
    assertSafeStorageKey(key);
    this.files.set(key, new Uint8Array(bytes));
  }

  async get(key: string): Promise<Uint8Array | null> {
    assertSafeStorageKey(key);
    const bytes = this.files.get(key);
    return bytes ? new Uint8Array(bytes) : null;
  }

  async exists(key: string): Promise<boolean> {
    assertSafeStorageKey(key);
    return this.files.has(key);
  }

  async remove(key: string): Promise<void> {
    assertSafeStorageKey(key);
    this.files.delete(key);
  }
}
