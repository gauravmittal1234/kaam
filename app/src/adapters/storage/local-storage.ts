import { randomBytes } from 'node:crypto';
import { link, lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  StorageConflictError,
  type StoragePort,
  type StoragePutOptions,
  type StoredFile,
  type StoredFileInfo,
} from '@/ports/storage';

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

  /**
   * Written to a temporary file first and then moved into place, so a reader never
   * sees half a file and a symlink planted at the final path is replaced, not followed.
   * Temporary and side files start with a dot, which no key may do.
   */
  async put(key: string, bytes: Uint8Array, options: StoragePutOptions = {}): Promise<void> {
    const file = this.resolve(key);
    const dir = path.dirname(file);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await this.assertInside(dir);
    const temp = path.join(dir, `.tmp-${randomBytes(12).toString('hex')}`);
    try {
      // 'wx' fails if the name exists, so this never writes through a planted link either.
      await writeFile(temp, bytes, { mode: 0o600, flag: 'wx' });
      if (options.overwrite) {
        await rename(temp, file);
      } else {
        try {
          // Unlike rename, a hard link fails when the target name is taken.
          await link(temp, file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new StorageConflictError();
          throw error;
        }
      }
      const meta = this.metaPath(file);
      if (options.contentType) {
        const metaTemp = `${temp}-meta`;
        await writeFile(metaTemp, JSON.stringify({ contentType: options.contentType }), {
          mode: 0o600,
          flag: 'wx',
        });
        await rename(metaTemp, meta);
      } else {
        await rm(meta, { force: true });
      }
    } finally {
      await rm(temp, { force: true });
      await rm(`${temp}-meta`, { force: true });
    }
  }

  async head(key: string): Promise<StoredFileInfo | null> {
    const file = this.resolve(key);
    if (!(await this.isFile(file))) return null;
    await this.assertInside(file);
    const { size } = await lstat(file);
    let contentType: string | null = null;
    try {
      const meta: unknown = JSON.parse(await readFile(this.metaPath(file), 'utf8'));
      const value = (meta as { contentType?: unknown } | null)?.contentType;
      if (typeof value === 'string') contentType = value;
    } catch {
      contentType = null;
    }
    return { size, contentType };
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
    await rm(this.metaPath(file), { force: true });
  }

  async list(folder: string): Promise<StoredFile[]> {
    const found: StoredFile[] = [];
    for (const file of await this.filesUnder(this.resolve(folder))) {
      if (path.basename(file).startsWith('.')) continue;
      const modifiedAt = await this.modifiedAt(file);
      const key = path.relative(this.root, file).split(path.sep).join('/');
      if (modifiedAt) found.push({ key, modifiedAt });
    }
    return found;
  }

  async removeUnfinished(folder: string, before: Date): Promise<void> {
    for (const file of await this.filesUnder(this.resolve(folder))) {
      if (!path.basename(file).startsWith('.tmp-')) continue;
      const modifiedAt = await this.modifiedAt(file);
      if (modifiedAt && modifiedAt < before) await rm(file, { force: true });
    }
  }

  /** Plain files only: a symlink is neither listed nor followed. */
  private async filesUnder(dir: string): Promise<string[]> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    await this.assertInside(dir);
    const files: string[] = [];
    for (const entry of entries) {
      const inside = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...(await this.filesUnder(inside)));
      else if (entry.isFile()) files.push(inside);
    }
    return files;
  }

  /** Null when the file went away in the meantime. */
  private async modifiedAt(file: string): Promise<Date | null> {
    try {
      return (await lstat(file)).mtime;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** Key to absolute path. The key check alone keeps the path inside the root. */
  private resolve(key: string): string {
    assertSafeStorageKey(key);
    const file = path.resolve(this.root, key);
    if (!file.startsWith(this.root + path.sep)) throw new StorageKeyError('it leaves the storage folder');
    return file;
  }

  private metaPath(file: string): string {
    return path.join(path.dirname(file), `.${path.basename(file)}.meta`);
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
      // lstat: a symlink is never a stored file, wherever it points.
      return (await lstat(file)).isFile();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      if ((error as NodeJS.ErrnoException).code === 'ENOTDIR') return false;
      throw error;
    }
  }
}
