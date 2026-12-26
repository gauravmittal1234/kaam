import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openToken, sealToken } from './token-box';

const key = () => randomBytes(32).toString('base64');
const TOKEN = '1//fake-refresh-token-for-tests';
const REFRESH = { purpose: 'gmail.refresh', userId: 100 };

describe('the token box', () => {
  it('opens what it sealed, for the same person and purpose', () => {
    const keys = [key()];
    expect(openToken(keys, sealToken(keys, TOKEN, REFRESH), REFRESH)).toBe(TOKEN);
  });

  it('never seals the same way twice, and does not show the token', () => {
    const keys = [key()];
    const a = sealToken(keys, TOKEN, REFRESH);
    expect(a).not.toBe(sealToken(keys, TOKEN, REFRESH));
    expect(a).not.toContain(TOKEN);
    expect(a).toMatch(/^v1\.[0-9a-f]{8}\.[\w-]+\.[\w-]+$/);
  });

  it('does not open for another person or another purpose', () => {
    const keys = [key()];
    const sealed = sealToken(keys, TOKEN, REFRESH);
    expect(openToken(keys, sealed, { ...REFRESH, userId: 101 })).toBeNull();
    expect(openToken(keys, sealed, { ...REFRESH, purpose: 'gmail.access' })).toBeNull();
  });

  it('does not open when any part was changed', () => {
    const keys = [key()];
    const parts = sealToken(keys, TOKEN, REFRESH).split('.');
    for (const at of [2, 3]) {
      const changed = [...parts];
      const bytes = Buffer.from(changed[at]!, 'base64url');
      bytes[0] = bytes[0]! ^ 1;
      changed[at] = bytes.toString('base64url');
      expect(openToken(keys, changed.join('.'), REFRESH)).toBeNull();
    }
    // A shortened tag is not accepted either.
    const cut = Buffer.from(parts[3]!, 'base64url').subarray(0, 8).toString('base64url');
    expect(openToken(keys, [...parts.slice(0, 3), cut].join('.'), REFRESH)).toBeNull();
    for (const junk of ['', 'v1', 'v2.a.b.c', TOKEN]) {
      expect(openToken(keys, junk, REFRESH)).toBeNull();
    }
  });

  it('opens with an earlier key while it is still listed, and seals with the first', () => {
    const [old, next] = [key(), key()];
    const sealed = sealToken([old], TOKEN, REFRESH);
    expect(openToken([next, old], sealed, REFRESH)).toBe(TOKEN);
    expect(openToken([next], sealed, REFRESH)).toBeNull();
    expect(openToken([next], sealToken([next, old], TOKEN, REFRESH), REFRESH)).toBe(TOKEN);
  });

  it('refuses a key that is not 32 bytes, without printing it', () => {
    const short = randomBytes(16).toString('base64');
    expect(() => sealToken([short], TOKEN, REFRESH)).toThrow('A token key must be 32 bytes.');
  });
});
