import { createHash, createHmac, randomBytes } from 'node:crypto';

/** 256 bits, base64url. The database holds only the SHA-256 of each. */
const SHAPE = /^[\w-]{43}$/;

export const newConfirmToken = (): string => randomBytes(32).toString('base64url');

/**
 * The same for every email about one entry, so the link in an old email still works. It is
 * made with AUTH_SECRET, which is not in the database, and it ends with the entry.
 */
export function leaveTokenFor(secret: string, entry: { id: number; createdAt: Date }): string {
  return createHmac('sha256', secret)
    .update(`waitlist-leave:${entry.id}:${entry.createdAt.getTime()}`)
    .digest('base64url');
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** The stored form of a token from a link, or null when it cannot be one. */
export const hashFromLink = (token: string): string | null =>
  SHAPE.test(token) ? hashToken(token) : null;

/** For the limits: which address asked, unreadable without AUTH_SECRET. */
export const hashEmail = (secret: string, email: string): string =>
  createHmac('sha256', secret).update(`waitlist-email:${email}`).digest('hex');
