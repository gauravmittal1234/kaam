import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';

/**
 * How a browser extension is given access: a short code shown to the signed-in person,
 * exchanged once for a long token. Each extension keeps its own table of tokens, so one
 * extension's token is unknown to the other's addresses and to the rest of Rolish.
 */

/** Letters and digits that cannot be mistaken for one another. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newPairingCode = (length: number): string =>
  Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Keyed, because a short code could otherwise be found by trying them all. */
export const hashPairingCode = (secret: string, purpose: string, code: string): string =>
  createHmac('sha256', secret).update(`${purpose}-pairing:${code}`).digest('hex');

export const newBrowserToken = (): string => randomBytes(32).toString('base64url');

/** 256 random bits need no key to be safe from guessing. */
export const hashBrowserToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** The hash of the token in an Authorization header, or null when there is none. */
export function bearerHash(authorization: string | null): string | null {
  const token = /^Bearer ([A-Za-z0-9_-]{43,200})$/.exec(authorization ?? '')?.[1];
  return token ? hashBrowserToken(token) : null;
}
