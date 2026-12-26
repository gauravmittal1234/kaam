/**
 * File storage. Keys are forward-slash paths made by our own code, e.g.
 * "resumes/101/8f3a.pdf": letters, digits, ".", "_" and "-" only, no segment
 * starting with a dot. Never build a key from a user-supplied file name.
 */
export interface StoragePort {
  /**
   * Store bytes under a new key. Writing over an existing key is refused unless
   * `overwrite` is set, because keys are random and a clash means a bug.
   */
  put(key: string, bytes: Uint8Array, options?: StoragePutOptions): Promise<void>;
  /** Size and the content type given at `put`, or null if nothing is stored under the key. */
  head(key: string): Promise<StoredFileInfo | null>;
  /** The stored bytes, or null if nothing is stored under the key. */
  get(key: string): Promise<Uint8Array | null>;
  exists(key: string): Promise<boolean>;
  remove(key: string): Promise<void>;
  /** Every stored file under a folder, e.g. "notetaker". For upkeep, not for screens. */
  list(folder: string): Promise<StoredFile[]>;
  /** Clear away what a `put` that never finished left under a folder before this time. */
  removeUnfinished(folder: string, before: Date): Promise<void>;
}

export interface StoragePutOptions {
  contentType?: string;
  overwrite?: boolean;
}

export interface StoredFileInfo {
  size: number;
  contentType: string | null;
}

export interface StoredFile {
  key: string;
  modifiedAt: Date;
}

/** `put` was asked to write over a key that already holds a file. */
export class StorageConflictError extends Error {
  constructor() {
    super('A file is already stored under this key.');
    this.name = 'StorageConflictError';
  }
}
