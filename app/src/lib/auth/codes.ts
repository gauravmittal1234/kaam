import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** Pure helpers for one-time sign-in codes. No database, no clock of their own. */

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Six random digits from the system's secure generator, leading zeros kept. */
export function generateCode(): string {
  return randomInt(0, 10 ** CODE_LENGTH)
    .toString()
    .padStart(CODE_LENGTH, '0');
}

/**
 * A six-digit code has only a million values, so a plain hash could be reversed by
 * anyone who read the table. The HMAC key (AUTH_SECRET) lives outside the database.
 */
export function hashCode(secret: string, email: string, code: string): string {
  return createHmac('sha256', secret)
    .update(`code:${normalizeEmail(email)}:${code}`)
    .digest('hex');
}

export function codeMatches(
  secret: string,
  email: string,
  code: string,
  storedHash: string,
): boolean {
  const candidate = Buffer.from(hashCode(secret, email, code), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (stored.length !== candidate.length) return false;
  return timingSafeEqual(candidate, stored);
}

/** The requesting address is only ever stored as a keyed hash, for rate limiting. */
export function hashIp(secret: string, ip: string): string {
  return createHmac('sha256', secret).update(`ip:${ip}`).digest('hex');
}

export interface CodeState {
  expiresAt: Date;
  consumedAt: Date | null;
  attemptCount: number;
}

export function isCodeUsable(code: CodeState, now: Date): boolean {
  return code.consumedAt === null && now < code.expiresAt && code.attemptCount < MAX_CODE_ATTEMPTS;
}
