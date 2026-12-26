import {
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  utimesSync,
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

  it('lists what is stored under a folder, with its age, and nothing else', async () => {
    expect(await storage.list('audio')).toEqual([]);
    await storage.put('audio/1/a.webm', bytes('a'), { contentType: 'audio/webm' });
    await storage.put('audio/2/b.webm', bytes('b'));
    await storage.put('other/c.webm', bytes('c'));
    writeFileSync(path.join(root, 'audio/1/.tmp-abc'), 'half');
    symlinkSync(path.join(root, 'other'), path.join(root, 'audio/link'));
    const files = await storage.list('audio');
    expect(files.map((file) => file.key).sort()).toEqual(['audio/1/a.webm', 'audio/2/b.webm']);
    expect(Math.abs((files[0]?.modifiedAt.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
    await expect(storage.list('../elsewhere')).rejects.toThrow('Invalid storage key');
  });

  it('removes half-written files once they are old, and no others', async () => {
    await storage.put('audio/1/a.webm', bytes('a'), { contentType: 'audio/webm' });
    const at = (name: string) => path.join(root, 'audio/1', name);
    const old = new Date(Date.now() - 7_200_000);
    for (const name of ['.tmp-old', '.tmp-old-meta', '.tmp-new']) writeFileSync(at(name), 'half');
    for (const name of ['.tmp-old', '.tmp-old-meta', 'a.webm', '.a.webm.meta']) {
      utimesSync(at(name), old, old);
    }
    await storage.removeUnfinished('audio', new Date(Date.now() - 3_600_000));
    expect(readdirSync(path.join(root, 'audio/1')).sort()).toEqual([
      '.a.webm.meta',
      '.tmp-new',
      'a.webm',
    ]);
    await expect(storage.removeUnfinished('nothing', new Date())).resolves.toBeUndefined();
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
