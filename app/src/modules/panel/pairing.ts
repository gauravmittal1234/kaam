import { recordAudit } from '@/lib/audit';
import {
  bearerHash,
  hashBrowserToken,
  hashPairingCode,
  newBrowserToken,
  newPairingCode,
} from '@/lib/auth/browser-keys';
import { hashIp } from '@/lib/auth/codes';
import { isInvited } from '@/lib/auth/invited';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { LIMITS, type PairRequest, type PairResponse } from './contract';
import { PanelError, refuse } from './failure';
import * as q from './queries';

/**
 * Connecting a browser's side panel: a short code shown to the signed-in candidate, exchanged
 * once for a long token that works on the panel's own addresses and nowhere else. The same
 * rules as the notetaker's browsers, with its own tables: neither token opens the other.
 */

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const FAILURE_WINDOW_MS = 10 * MINUTE_MS;
const TOUCH_EVERY_MS = 5 * MINUTE_MS;
const KEEP_DEAD_TOKENS_MS = 30 * DAY_MS;

const hashCode = (code: string) => hashPairingCode(getConfig().authSecret, 'panel', code);

async function assertCandidate(userId: number): Promise<void> {
  if (!(await q.loadCandidate(userId))) throw errors.forbidden();
}

/** Drop what is no longer needed: used-up codes, day-old wrong tries, tokens dead for a month. */
export async function runPanelUpkeep(now = new Date()): Promise<void> {
  await q.purgeOld({
    now,
    failures: new Date(now.getTime() - DAY_MS),
    tokens: new Date(now.getTime() - KEEP_DEAD_TOKENS_MS),
  });
}

export async function createPanelCode(
  userId: number,
  options: { now?: Date } = {},
): Promise<{ code: string; expiresAt: Date }> {
  await assertCandidate(userId);
  const now = options.now ?? new Date();
  const code = newPairingCode(LIMITS.pairingCodeLength);
  const expiresAt = new Date(now.getTime() + LIMITS.pairingCodeTtlSeconds * 1000);
  // The code before it stops working: only the one on the screen is good.
  await inSqlTransaction((tx) => q.putPairingCode(tx, userId, hashCode(code), expiresAt));
  return { code, expiresAt };
}

/** Exchange a code for a token. `address` is the caller's network address, or null if unknown. */
export async function redeemPanelCode(
  request: PairRequest,
  options: { address: string | null; now?: Date },
): Promise<PairResponse> {
  const now = options.now ?? new Date();
  const ipHash = options.address ? hashIp(getConfig().authSecret, options.address) : null;
  const token = newBrowserToken();
  // The outcome is returned, not thrown, so that a wrong code is still counted.
  const outcome = await inSqlTransaction(async (tx) => {
    if (ipHash) {
      await lockKey(tx, `panel-pair:${ipHash}`);
      const since = new Date(now.getTime() - FAILURE_WINDOW_MS);
      if ((await q.countPairingFailures(tx, ipHash, since)) >= LIMITS.pairingAttempts) {
        return 'locked' as const;
      }
    }
    const userId = await q.takePairingCode(tx, hashCode(request.code), now);
    if (userId === null) {
      if (ipHash) await q.insertPairingFailure(tx, ipHash, now);
      return 'wrong' as const;
    }
    const id = await q.insertToken(tx, {
      userId,
      tokenHash: hashBrowserToken(token),
      deviceLabel: request.deviceLabel.replace(/\s+/g, ' ').trim() || 'A browser',
      expiresAt: new Date(now.getTime() + LIMITS.tokenTtlDays * DAY_MS),
    });
    return { id, userId };
  });
  if (outcome === 'locked') {
    throw new PanelError('pairing_locked', 'Too many wrong codes. Wait ten minutes.');
  }
  if (outcome === 'wrong') {
    throw new PanelError('pairing_code_invalid', 'That code is wrong, used or out of date.');
  }
  await recordAudit({
    actorUserId: outcome.userId,
    action: 'panel.browser_paired',
    subjectType: 'panel_browser',
    subjectId: outcome.id,
  });
  const person = await q.loadCandidate(outcome.userId);
  const firstName = person?.name?.trim().split(/\s+/)[0]?.slice(0, 80);
  return { token, accountLabel: firstName || 'your account' };
}

export interface PanelHolder {
  tokenId: number;
  userId: number;
}

/** Who a request speaks for, from its Authorization header alone. Cookies are never read. */
export async function authenticatePanel(
  authorization: string | null,
  options: { now?: Date } = {},
): Promise<PanelHolder> {
  const now = options.now ?? new Date();
  const hash = bearerHash(authorization);
  const row = hash ? await q.loadToken(hash, now) : null;
  if (!row || !isInvited(row.email)) throw refuse.unauthorised();
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await q.touchToken(row.id, now);
  }
  return { tokenId: row.id, userId: row.userId };
}

export async function revokeOwnPanelToken(holder: PanelHolder): Promise<void> {
  await q.revokeToken(holder.userId, holder.tokenId);
}

export async function listPanelBrowsers(userId: number): Promise<q.PanelBrowser[]> {
  await assertCandidate(userId);
  return q.listTokens(userId, new Date());
}

export async function removePanelBrowser(userId: number, browserId: number): Promise<void> {
  await assertCandidate(userId);
  if (!(await q.revokeToken(userId, browserId))) {
    throw errors.notFound('That browser is not connected.');
  }
  await recordAudit({
    actorUserId: userId,
    action: 'panel.browser_removed',
    subjectType: 'panel_browser',
    subjectId: browserId,
  });
}
