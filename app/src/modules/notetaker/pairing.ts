import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { hashIp } from '@/lib/auth/codes';
import { isInvited } from '@/lib/auth/invited';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { assertCandidate, isNotetakerOn, NOTETAKER_OFF } from './access';
import { LIMITS, type PairRequest, type PairResponse } from './contract';
import { NotetakerError, refuse } from './failure';
import { DAY_MS, PAIRING_CODES_PER_DAY } from './limits';
import {
  addUsage,
  countPairingFailures,
  insertPairingFailure,
  insertToken,
  listTokens,
  loadFirstName,
  loadToken,
  putPairingCode,
  revokeToken,
  sumUsage,
  takePairingCode,
  touchToken,
} from './queries';

/**
 * Connecting a browser: a short code shown to the signed-in candidate, exchanged once for a
 * long token that works on the notetaker's own addresses and nowhere else. It is kept in
 * its own table, so neither a web session nor any other key of Rolish's can stand in for it.
 */

/** Letters and digits that cannot be mistaken for one another. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const TOUCH_EVERY_MS = 5 * 60 * 1000;

const hashCode = (code: string) =>
  createHmac('sha256', getConfig().authSecret).update(`notetaker-pairing:${code}`).digest('hex');
/** Keyed, so nobody can work out the user number from it. */
const accountIdOf = (userId: number) =>
  `acc_${createHmac('sha256', getConfig().authSecret)
    .update(`notetaker-account:${userId}`)
    .digest('hex')
    .slice(0, 32)}`;
/** 256 random bits need no key to be safe from guessing. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createPairingCode(
  userId: number,
  options: { now?: Date } = {},
): Promise<{ code: string; expiresAt: Date }> {
  const now = options.now ?? new Date();
  if (!isNotetakerOn()) throw errors.conflict(NOTETAKER_OFF);
  const code = Array.from(
    { length: LIMITS.pairingCodeLength },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('');
  const expiresAt = new Date(now.getTime() + LIMITS.pairingCodeTtlSeconds * 1000);
  await inSqlTransaction(async (tx) => {
    await assertCandidate(userId, tx);
    await lockKey(tx, `notetaker:${userId}`);
    const used = await sumUsage(tx, userId, 'code', new Date(now.getTime() - DAY_MS));
    if (used >= PAIRING_CODES_PER_DAY) {
      throw errors.rateLimited('You have asked for many codes today. Try again tomorrow.');
    }
    await addUsage(tx, userId, 'code', 1, now);
    // The code before it stops working: only the one on the screen is good.
    await putPairingCode(tx, userId, hashCode(code), expiresAt);
  });
  return { code, expiresAt };
}

/** Exchange a code for a token. `address` is the caller's network address, or null if unknown. */
export async function redeemPairingCode(
  request: PairRequest,
  options: { address: string | null; now?: Date },
): Promise<PairResponse> {
  const now = options.now ?? new Date();
  const ipHash = options.address ? hashIp(getConfig().authSecret, options.address) : null;
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + LIMITS.tokenTtlDays * DAY_MS);
  // The outcome is returned, not thrown, so that a wrong code is still counted.
  const outcome = await inSqlTransaction(async (tx) => {
    if (ipHash) {
      await lockKey(tx, `notetaker-pair:${ipHash}`);
      const since = new Date(now.getTime() - FAILURE_WINDOW_MS);
      if ((await countPairingFailures(tx, ipHash, since)) >= LIMITS.pairingAttempts) {
        return 'locked' as const;
      }
    }
    const userId = await takePairingCode(tx, hashCode(request.code), now);
    if (userId === null) {
      if (ipHash) await insertPairingFailure(tx, ipHash, now);
      return 'wrong' as const;
    }
    const id = await insertToken(tx, {
      userId,
      tokenHash: hashToken(token),
      deviceLabel: request.deviceLabel.replace(/\s+/g, ' ').trim() || 'A browser',
      expiresAt,
    });
    return { id, userId };
  });
  if (outcome === 'locked') {
    throw new NotetakerError('pairing_locked', 'Too many wrong codes. Wait ten minutes.');
  }
  if (outcome === 'wrong') {
    throw new NotetakerError('pairing_code_invalid', 'That code is wrong, used or out of date.');
  }
  await recordAudit({
    actorUserId: outcome.userId,
    action: 'notetaker.browser_paired',
    subjectType: 'notetaker_browser',
    subjectId: outcome.id,
  });
  return {
    token,
    tokenId: `tok_${outcome.id}`,
    expiresAt: expiresAt.toISOString(),
    accountLabel: (await loadFirstName(outcome.userId)) ?? 'your account',
    accountId: accountIdOf(outcome.userId),
  };
}

export interface TokenHolder {
  tokenId: number;
  userId: number;
}

/** Who a request speaks for, from its Authorization header alone. Cookies are never read. */
export async function authenticateToken(
  authorization: string | null,
  options: { now?: Date } = {},
): Promise<TokenHolder> {
  const now = options.now ?? new Date();
  const token = /^Bearer ([A-Za-z0-9_-]{43,200})$/.exec(authorization ?? '')?.[1];
  const row = token ? await loadToken(hashToken(token), now) : null;
  if (!row || !isInvited(row.email)) throw refuse.unauthorised();
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await touchToken(row.id, now);
  }
  return { tokenId: row.id, userId: row.userId };
}

export async function revokeOwnToken(holder: TokenHolder): Promise<void> {
  await revokeToken(holder.userId, holder.tokenId);
}

export interface PairedBrowser {
  id: number;
  /** From the browser: untrusted text. */
  deviceLabel: string;
  pairedAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
}

export async function listBrowsers(
  userId: number,
  options: { now?: Date } = {},
): Promise<PairedBrowser[]> {
  await assertCandidate(userId);
  return listTokens(userId, options.now ?? new Date());
}

export async function removeBrowser(userId: number, browserId: number): Promise<void> {
  await assertCandidate(userId);
  if (!(await revokeToken(userId, browserId))) {
    throw errors.notFound('That browser is not connected.');
  }
  await recordAudit({
    actorUserId: userId,
    action: 'notetaker.browser_removed',
    subjectType: 'notetaker_browser',
    subjectId: browserId,
  });
}
