import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Seals a secret for storage: AES-256-GCM with a fresh nonce every time.
 *
 * The person's id and what the secret is for are bound in as associated data, so a sealed
 * value copied to another person's row, or into another column, does not open. The stored
 * text names the key it was sealed with, so keys can be changed: the first key seals, and
 * any listed key opens.
 */

export interface TokenUse {
  /** What the secret is, such as "gmail.refresh". */
  purpose: string;
  userId: number;
}

const VERSION = 'v1';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

function keyBytes(key: string): Buffer {
  const bytes = Buffer.from(key, 'base64');
  if (bytes.length !== 32) throw new Error('A token key must be 32 bytes.');
  return bytes;
}

/** Tells keys apart without saying anything useful about them. */
const keyId = (bytes: Buffer) =>
  createHash('sha256').update('token-key-id\n').update(bytes).digest('hex').slice(0, 8);

const associated = (use: TokenUse) =>
  Buffer.from(`${VERSION}\n${use.purpose}\n${use.userId}`, 'utf8');

export function sealToken(keys: string[], secret: string, use: TokenUse): string {
  if (!keys[0]) throw new Error('There is no key to seal tokens with.');
  const key = keyBytes(keys[0]);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associated(use));
  const sealed = Buffer.concat([
    cipher.update(secret, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return [VERSION, keyId(key), nonce.toString('base64url'), sealed.toString('base64url')].join('.');
}

/** The secret, or null when it does not open: another person's, changed, or an unknown key. */
export function openToken(keys: string[], stored: string, use: TokenUse): string | null {
  const [version, id, nonceText, sealedText, ...rest] = stored.split('.');
  if (version !== VERSION || !id || !nonceText || !sealedText || rest.length > 0) return null;
  const key = keys.map(keyBytes).find((candidate) => keyId(candidate) === id);
  if (!key) return null;
  const nonce = Buffer.from(nonceText, 'base64url');
  const sealed = Buffer.from(sealedText, 'base64url');
  if (nonce.length !== NONCE_BYTES || sealed.length <= TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(associated(use));
    decipher.setAuthTag(sealed.subarray(-TAG_BYTES));
    return Buffer.concat([
      decipher.update(sealed.subarray(0, -TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}
