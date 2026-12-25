import { mkdtempSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { LocalStorage } from './local-storage';

let base: string;
let root: string;
let storage: LocalStorage;
const bytes = (text: string) => new TextEncoder().encode(text);

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'kaam-storage-'));
  root = path.join(base, 'storage');
  storage = new LocalStorage(root);
});

describe('LocalStorage', () => {
  it('stores and returns bytes under a nested key', async () => {
    await storage.put('resumes/101/cv.pdf', bytes('hello'), { contentType: 'application/pdf' });
    expect(await storage.exists('resumes/101/cv.pdf')).toBe(true);
    expect(new TextDecoder().decode((await storage.get('resumes/101/cv.pdf')) ?? undefined)).toBe('hello');
  });

  it('returns null for a key that was never stored', async () => {
    expect(await storage.get('resumes/none.pdf')).toBeNull();
    expect(await storage.exists('resumes/none.pdf')).toBe(false);
  });

  it('removes a stored file, and removing a missing one is not an error', async () => {
    await storage.put('a/b.txt', bytes('x'));
    await storage.remove('a/b.txt');
    expect(await storage.exists('a/b.txt')).toBe(false);
    await expect(storage.remove('a/b.txt')).resolves.toBeUndefined();
  });

  const unsafeKeys = [
    '../outside.txt',
    'a/../../outside.txt',
    '/etc/passwd',
    'a//b.txt',
    'a/./b.txt',
    'a/..',
    '',
    'a/',
    'a\\..\\b.txt',
    'a/b\0.txt',
    '.env',
    'a/.hidden',
    'a b/c.txt',
    '%2e%2e/outside.txt',
    `${'a'.repeat(600)}.txt`,
  ];
  it.each(unsafeKeys)('rejects the unsafe key %j for every operation', async (key) => {
    await expect(storage.put(key, bytes('x'))).rejects.toThrow(/storage key/i);
    await expect(storage.get(key)).rejects.toThrow(/storage key/i);
    await expect(storage.exists(key)).rejects.toThrow(/storage key/i);
    await expect(storage.remove(key)).rejects.toThrow(/storage key/i);
  });

  it('writes nothing outside its folder when a key is rejected', async () => {
    await storage.put('../outside.txt', bytes('x')).catch(() => undefined);
    expect(readdirSync(base).filter((name) => name !== 'storage')).toEqual([]);
  });

  it('refuses to follow a symlinked folder that leads outside', async () => {
    const outside = path.join(base, 'elsewhere');
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'secret.txt'), 'top secret');
    mkdirSync(root, { recursive: true });
    symlinkSync(outside, path.join(root, 'link'));
    await expect(storage.get('link/secret.txt')).rejects.toThrow(/outside/i);
    await expect(storage.put('link/new.txt', bytes('x'))).rejects.toThrow(/outside/i);
    expect(readdirSync(outside)).toEqual(['secret.txt']);
  });
});
