/**
 * File storage. Keys are forward-slash paths made by our own code, e.g.
 * "resumes/101/8f3a.pdf": letters, digits, ".", "_" and "-" only, no segment
 * starting with a dot. Never build a key from a user-supplied file name.
 */
export interface StoragePort {
  put(key: string, bytes: Uint8Array, options?: { contentType?: string }): Promise<void>;
  /** The stored bytes, or null if nothing is stored under the key. */
  get(key: string): Promise<Uint8Array | null>;
  exists(key: string): Promise<boolean>;
  remove(key: string): Promise<void>;
}
