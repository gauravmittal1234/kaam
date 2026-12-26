import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Pure helpers for one-time sign-in codes. No database, no clock of their own. */

export const CODE_LENGTH = 8;
export const CODE_TTL_MS = 10 * 60 * 1000;
/** Wrong guesses allowed against one code. */
export const MAX_CODE_ATTEMPTS = 5;
/** Wrong guesses allowed against one code while the email is being guessed at. */
export const GUARDED_CODE_ATTEMPTS = 1;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Eight random digits from the system's secure generator, leading zeros kept. */
export function generateCode(): string {
  return randomInt(0, 10 ** CODE_LENGTH)
    .toString()
    .padStart(CODE_LENGTH, '0');
}

/** How a code is written in a message: two groups of four, easier to read and type. */
export function formatCode(code: string): string {
  return `${code.slice(0, CODE_LENGTH / 2)} ${code.slice(CODE_LENGTH / 2)}`;
}

/**
 * An eight-digit code has only a hundred million values, so a plain hash could be reversed by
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

export function isCodeUsable(
  code: CodeState,
  now: Date,
  maxAttempts: number = MAX_CODE_ATTEMPTS,
): boolean {
  return code.consumedAt === null && now < code.expiresAt && code.attemptCount < maxAttempts;
}

/**
 * A code can only be tried from the browser that asked for it. That browser holds this
 * random token in a cookie; the table holds only its hash.
 */
export function generateRequestToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRequestToken(token: string): string {
  return createHash('sha256').update(`signin:${token}`).digest('hex');
}

/**
 * Given to a browser once it has signed in as an email. It proves nothing about who is
 * using the browser and grants no access: it only gives that browser its own allowance
 * of code requests for that email, which strangers cannot use up.
 */
export function deviceToken(secret: string, email: string): string {
  return createHmac('sha256', secret)
    .update(`device:${normalizeEmail(email)}`)
    .digest('base64url');
}

export function isKnownDevice(secret: string, email: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(deviceToken(secret, email));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
