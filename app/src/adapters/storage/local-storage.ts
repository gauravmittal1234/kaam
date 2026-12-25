import { mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { StoragePort } from '@/ports/storage';

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const MAX_KEY_LENGTH = 512;

export class StorageKeyError extends Error {
  constructor(reason: string) {
    super(`Invalid storage key: ${reason}`);
    this.name = 'StorageKeyError';
  }
}

/** Throws unless the key is a plain relative path of safe segments. */
export function assertSafeStorageKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0) throw new StorageKeyError('it is empty');
  if (key.length > MAX_KEY_LENGTH) throw new StorageKeyError('it is too long');
  for (const segment of key.split('/')) {
    if (!SEGMENT.test(segment)) {
      throw new StorageKeyError('each part may use only letters, digits, ".", "_" and "-", and may not start with a dot');
    }
  }
}

/** Files on local disk under one folder. For development; S3-compatible storage comes later. */
export class LocalStorage implements StoragePort {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  async put(key: string, bytes: Uint8Array, _options?: { contentType?: string }): Promise<void> {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await this.assertInside(path.dirname(file));
    await writeFile(file, bytes, { mode: 0o600 });
  }

  async get(key: string): Promise<Uint8Array | null> {
    const file = this.resolve(key);
    if (!(await this.isFile(file))) return null;
    await this.assertInside(file);
    return new Uint8Array(await readFile(file));
  }

  async exists(key: string): Promise<boolean> {
    const file = this.resolve(key);
    if (!(await this.isFile(file))) return false;
    await this.assertInside(file);
    return true;
  }

  async remove(key: string): Promise<void> {
    const file = this.resolve(key);
    if (!(await this.isFile(file))) return;
    await this.assertInside(file);
    await rm(file, { force: true });
  }

  /** Key to absolute path. The key check alone keeps the path inside the root. */
  private resolve(key: string): string {
    assertSafeStorageKey(key);
    const file = path.resolve(this.root, key);
    if (!file.startsWith(this.root + path.sep)) throw new StorageKeyError('it leaves the storage folder');
    return file;
  }

  /** Second line of defence: follow symlinks and check where the path really is. */
  private async assertInside(target: string): Promise<void> {
    const [realRoot, realTarget] = await Promise.all([realpath(this.root), realpath(target)]);
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
      throw new Error('Storage path resolves outside the storage folder.');
    }
  }

  private async isFile(file: string): Promise<boolean> {
    try {
      return (await stat(file)).isFile();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      if ((error as NodeJS.ErrnoException).code === 'ENOTDIR') return false;
      throw error;
    }
  }
}
