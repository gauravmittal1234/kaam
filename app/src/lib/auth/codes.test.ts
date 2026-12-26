import { describe, expect, it } from 'vitest';
import {
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  deviceToken,
  formatCode,
  generateCode,
  generateRequestToken,
  hashRequestToken,
  isKnownDevice,
  hashCode,
  hashIp,
  isCodeUsable,
  normalizeEmail,
} from './codes';

const SECRET = 's'.repeat(40);

describe('generateCode', () => {
  it('makes eight digits, keeping leading zeros', () => {
    for (let i = 0; i < 200; i += 1) expect(generateCode()).toMatch(/^\d{8}$/);
  });

  it('is shown as two groups of four', () => {
    expect(formatCode('00421137')).toBe('0042 1137');
  });

  it('does not repeat itself in a small sample', () => {
    const sample = new Set(Array.from({ length: 50 }, () => generateCode()));
    expect(sample.size).toBeGreaterThan(40);
  });
});

describe('hashCode', () => {
  it('is a 64-character hex digest that never contains the code', () => {
    const hash = hashCode(SECRET, 'a@example.test', '123456');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('123456');
  });

  it('depends on the code, the email and the server secret', () => {
    const base = hashCode(SECRET, 'a@example.test', '123456');
    expect(hashCode(SECRET, 'a@example.test', '123457')).not.toBe(base);
    expect(hashCode(SECRET, 'b@example.test', '123456')).not.toBe(base);
    expect(hashCode('t'.repeat(40), 'a@example.test', '123456')).not.toBe(base);
    expect(hashCode(SECRET, 'a@example.test', '123456')).toBe(base);
  });
});

describe('codeMatches', () => {
  it('accepts the right code and rejects a wrong or malformed one', () => {
    const hash = hashCode(SECRET, 'a@example.test', '004211');
    expect(codeMatches(SECRET, 'a@example.test', '004211', hash)).toBe(true);
    expect(codeMatches(SECRET, 'a@example.test', '004212', hash)).toBe(false);
    expect(codeMatches(SECRET, 'a@example.test', '', hash)).toBe(false);
    expect(codeMatches(SECRET, 'a@example.test', '004211', 'short')).toBe(false);
  });
});

describe('isCodeUsable', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const fresh = {
    expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    consumedAt: null,
    attemptCount: 0,
  };

  it('is usable until the moment it expires', () => {
    expect(isCodeUsable(fresh, now)).toBe(true);
    expect(isCodeUsable(fresh, new Date(fresh.expiresAt.getTime() - 1))).toBe(true);
    expect(isCodeUsable(fresh, fresh.expiresAt)).toBe(false);
  });

  it('lasts ten minutes', () => {
    expect(CODE_TTL_MS).toBe(10 * 60 * 1000);
  });

  it('is not usable once consumed', () => {
    expect(isCodeUsable({ ...fresh, consumedAt: now }, now)).toBe(false);
  });

  it('is not usable after five attempts', () => {
    expect(MAX_CODE_ATTEMPTS).toBe(5);
    expect(isCodeUsable({ ...fresh, attemptCount: 4 }, now)).toBe(true);
    expect(isCodeUsable({ ...fresh, attemptCount: 5 }, now)).toBe(false);
  });
});

describe('isCodeUsable with a lower limit', () => {
  it('allows only as many wrong tries as it is told', () => {
    const now = new Date('2026-12-25T10:00:00Z');
    const code = { expiresAt: new Date(now.getTime() + 1000), consumedAt: null, attemptCount: 1 };
    expect(isCodeUsable(code, now)).toBe(true);
    expect(isCodeUsable(code, now, 1)).toBe(false);
    expect(isCodeUsable({ ...code, attemptCount: 0 }, now, 1)).toBe(true);
  });
});

describe('browser tokens', () => {
  it('makes a long random request token and stores only its hash', () => {
    const token = generateRequestToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(generateRequestToken()).not.toBe(token);
    expect(hashRequestToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRequestToken(token)).not.toContain(token);
  });

  it('recognises a known-device token only for its own email and secret', () => {
    const token = deviceToken(SECRET, 'a@example.test');
    expect(isKnownDevice(SECRET, 'a@example.test', token)).toBe(true);
    expect(isKnownDevice(SECRET, ' A@Example.test', token)).toBe(true);
    expect(isKnownDevice(SECRET, 'b@example.test', token)).toBe(false);
    expect(isKnownDevice('t'.repeat(40), 'a@example.test', token)).toBe(false);
    expect(isKnownDevice(SECRET, 'a@example.test', undefined)).toBe(false);
    expect(isKnownDevice(SECRET, 'a@example.test', 'made-up')).toBe(false);
  });
});

describe('normalizeEmail and hashIp', () => {
  it('trims and lower-cases an email', () => {
    expect(normalizeEmail('  Asha.Demo@Example.TEST ')).toBe('asha.demo@example.test');
  });

  it('hashes an address so the address itself is not stored', () => {
    const hash = hashIp(SECRET, '203.0.113.9');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203');
    expect(hashIp(SECRET, '203.0.113.9')).toBe(hash);
    expect(hashIp(SECRET, '203.0.113.10')).not.toBe(hash);
  });
});
