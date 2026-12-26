import { assertSafeStorageKey } from '@/adapters/storage/local-storage';
import {
  StorageConflictError,
  type StoragePort,
  type StoragePutOptions,
  type StoredFile,
  type StoredFileInfo,
} from '@/ports/storage';

/** File storage held in memory, for tests. Applies the same key rules as the real one. */
export class MemoryStorage implements StoragePort {
  readonly files = new Map<string, Uint8Array>();
  private readonly contentTypes = new Map<string, string>();
  private readonly putAt = new Map<string, Date>();

  async put(key: string, bytes: Uint8Array, options: StoragePutOptions = {}): Promise<void> {
    assertSafeStorageKey(key);
    if (this.files.has(key) && !options.overwrite) throw new StorageConflictError();
    this.files.set(key, new Uint8Array(bytes));
    this.putAt.set(key, new Date());
    if (options.contentType) this.contentTypes.set(key, options.contentType);
    else this.contentTypes.delete(key);
  }

  async head(key: string): Promise<StoredFileInfo | null> {
    assertSafeStorageKey(key);
    const bytes = this.files.get(key);
    return bytes ? { size: bytes.length, contentType: this.contentTypes.get(key) ?? null } : null;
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
    this.contentTypes.delete(key);
  }

  async list(folder: string): Promise<StoredFile[]> {
    assertSafeStorageKey(folder);
    return [...this.files.keys()]
      .filter((key) => key.startsWith(`${folder}/`))
      .map((key) => ({ key, modifiedAt: this.putAt.get(key) ?? new Date() }));
  }

  /** Nothing here is ever half written. */
  async removeUnfinished(folder: string): Promise<void> {
    assertSafeStorageKey(folder);
  }
}
