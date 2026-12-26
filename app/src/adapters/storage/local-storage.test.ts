import {
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { LocalStorage } from './local-storage';

let base: string;
let root: string;
let storage: LocalStorage;
const bytes = (text: string) => new TextEncoder().encode(text);

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'rolish-storage-'));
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

  it('replaces a symlink at the final path instead of writing through it', async () => {
    const outside = path.join(base, 'victim.txt');
    writeFileSync(outside, 'untouched');
    mkdirSync(path.join(root, 'a'), { recursive: true });
    symlinkSync(outside, path.join(root, 'a', 'b.txt'));
    await storage.put('a/b.txt', bytes('new'), { overwrite: true });
    expect(readFileSync(outside, 'utf8')).toBe('untouched');
    expect(lstatSync(path.join(root, 'a', 'b.txt')).isSymbolicLink()).toBe(false);
    expect(new TextDecoder().decode((await storage.get('a/b.txt')) ?? undefined)).toBe('new');
  });

  it('refuses to write over an existing key unless asked to', async () => {
    await storage.put('a/b.txt', bytes('first'));
    await expect(storage.put('a/b.txt', bytes('second'))).rejects.toThrow(/already/i);
    expect(new TextDecoder().decode((await storage.get('a/b.txt')) ?? undefined)).toBe('first');
    await storage.put('a/b.txt', bytes('third'), { overwrite: true });
    expect(new TextDecoder().decode((await storage.get('a/b.txt')) ?? undefined)).toBe('third');
  });

  it('leaves no temporary files behind, also when the write is refused', async () => {
    await storage.put('a/b.txt', bytes('first'));
    await storage.put('a/b.txt', bytes('second')).catch(() => undefined);
    await storage.put('a/c.txt', bytes('x'), { contentType: 'text/plain' });
    await storage.remove('a/c.txt');
    expect(readdirSync(path.join(root, 'a'))).toEqual(['b.txt']);
  });

  it('keeps the content type and size it was given', async () => {
    await storage.put('a/b.pdf', bytes('hello'), { contentType: 'application/pdf' });
    expect(await storage.head('a/b.pdf')).toEqual({ size: 5, contentType: 'application/pdf' });
    await storage.put('a/plain', bytes('x'));
    expect(await storage.head('a/plain')).toEqual({ size: 1, contentType: null });
    expect(await storage.head('a/none')).toBeNull();
  });
});
