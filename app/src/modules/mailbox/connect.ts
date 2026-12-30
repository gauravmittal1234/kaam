import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { GMAIL_SCOPES, GoogleError } from '@/adapters/google/oauth';
import { recordAudit } from '@/lib/audit';
import { hashSessionToken } from '@/lib/auth/sessions';
import { getConfig } from '@/lib/config';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import {
  countAttemptsSince,
  findSessionId,
  insertAttempt,
  inTransaction,
  loadEmail,
  loadLiveMailbox,
  lockKey,
  lockLiveMailbox,
  ownerOfAddress,
  takeAttempt,
  updateMailbox,
  upsertMailbox,
} from './queries';
import { google, openRefreshToken, sealTokens } from './tokens';
import {
  safeReturnPath,
  type ConnectOutcome,
  type DisconnectResult,
  type MailboxView,
} from './types';

/**
 * Connecting and disconnecting a candidate's Gmail.
 *
 * Google's answer arrives as an ordinary page visit that anyone could craft, so it is
 * believed only when it names an attempt that this person started, in this session, in
 * this browser, less than ten minutes ago, and that no answer has named before. The
 * browser is known by a cookie holding the PKCE verifier; the server keeps only its
 * challenge, so a stolen database row cannot finish an attempt either.
 */

export const ATTEMPT_MINUTES = 10;
export const ATTEMPTS_PER_HOUR = 20;

const sha256 = (text: string) => createHash('sha256').update(text);
const challengeOf = (verifier: string) => sha256(verifier).digest('base64url');
const sameText = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Whether this person is offered to connect Gmail. Google turns away everyone but its listed
 * testers until it has approved the app, so the others send from their own email instead.
 */
export async function mayConnectGmail(userId: number): Promise<boolean> {
  const { adapters, gmailTesters } = getConfig();
  if (adapters.mail !== 'gmail') return false;
  if (gmailTesters === null) return true;
  const email = await loadEmail(userId);
  return email !== null && gmailTesters.has(email.toLowerCase());
}

/** Begin: where to send the browser, and what to leave in its cookie. */
export async function startConnect(input: {
  userId: number;
  sessionToken: string;
  returnTo: string;
  now?: Date;
}): Promise<{ url: string; browserToken: string }> {
  const now = input.now ?? new Date();
  const returnTo = safeReturnPath(input.returnTo);
  if (!returnTo) throw errors.validation('That page cannot be returned to.');
  if (getConfig().adapters.mail !== 'gmail') {
    throw errors.conflict('Connecting Gmail is not set up here.');
  }
  if (!(await mayConnectGmail(input.userId))) {
    throw errors.conflict('Connecting Gmail is not open to you yet. Send from your own email.');
  }
  const oauth = google();
  const sessionId = await findSessionId(input.userId, hashSessionToken(input.sessionToken));
  if (sessionId === null) throw errors.unauthenticated();

  const state = randomBytes(32).toString('base64url');
  // 32 random bytes make 43 characters: the shortest verifier PKCE allows.
  const browserToken = randomBytes(32).toString('base64url');
  const codeChallenge = challengeOf(browserToken);
  await inTransaction(async (tx) => {
    await lockKey(tx, `mailbox-user:${input.userId}`);
    const hourAgo = new Date(now.getTime() - 60 * 60_000);
    if ((await countAttemptsSince(tx, input.userId, hourAgo)) >= ATTEMPTS_PER_HOUR) {
      throw errors.rateLimited('You have tried to connect many times. Try again in an hour.');
    }
    await insertAttempt(tx, {
      userId: input.userId,
      sessionId,
      stateHash: sha256(state).digest('hex'),
      codeChallenge,
      returnTo,
      expiresAt: new Date(now.getTime() + ATTEMPT_MINUTES * 60_000),
      createdAt: now,
    });
  });
  return { url: oauth.authorizeUrl({ state, codeChallenge }), browserToken };
}

const answerSchema = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(512).optional(),
  error: z.string().min(1).max(200).optional(),
});

export interface ConnectResult {
  outcome: ConnectOutcome;
  /** Where the attempt was started. Null when the answer named no attempt of this person's. */
  returnTo: string | null;
}

/** Finish: Google has sent the browser back with an answer. Never throws for a bad answer. */
export async function finishConnect(input: {
  userId: number;
  sessionToken: string;
  browserToken: string | undefined;
  query: Record<string, string | undefined>;
  now?: Date;
}): Promise<ConnectResult> {
  const now = input.now ?? new Date();
  const answer = answerSchema.safeParse(input.query);
  const sessionId = await findSessionId(input.userId, hashSessionToken(input.sessionToken));
  if (!answer.success || sessionId === null) return { outcome: 'expired', returnTo: null };

  // Used up before anything else is looked at, whatever the answer turns out to be.
  const stateHash = sha256(answer.data.state).digest('hex');
  const attempt = await takeAttempt(input.userId, sessionId, stateHash, now);
  if (!attempt) return { outcome: 'expired', returnTo: null };
  const { returnTo } = attempt;
  if (!input.browserToken || !sameText(challengeOf(input.browserToken), attempt.codeChallenge)) {
    return { outcome: 'expired', returnTo };
  }
  if (answer.data.error) {
    return { outcome: answer.data.error === 'access_denied' ? 'cancelled' : 'error', returnTo };
  }
  if (!answer.data.code) return { outcome: 'error', returnTo };

  try {
    const outcome = await connectWith(input.userId, answer.data.code, input.browserToken, now);
    return { outcome, returnTo };
  } catch (error) {
    if (!(error instanceof GoogleError)) throw error;
    getLogger().warn('mailbox.connect_failed', { kind: error.kind, reason: error.reason });
    const outcome = (
      { invalid_grant: 'expired', misconfigured: 'setup', unavailable: 'error' } as const
    )[error.kind];
    return { outcome, returnTo };
  }
}

async function connectWith(
  userId: number,
  code: string,
  codeVerifier: string,
  now: Date,
): Promise<ConnectOutcome> {
  const oauth = google();
  const tokens = await oauth.exchangeCode({ code, codeVerifier });
  // Google lets people untick a permission and still sends them back as if all were well.
  const granted = tokens.scopes ?? [];
  const canSend = granted.includes(GMAIL_SCOPES.send);
  const canRead = granted.includes(GMAIL_SCOPES.read);
  // Without the reading permission Google does not say whose mailbox this is, so the access
  // cannot be given back: it might be someone's live connection. The screen says where to.
  if (!canRead) return canSend ? 'missing_read' : 'missing_both';
  const token = tokens.refreshToken ?? tokens.accessToken;
  if (!canSend) {
    const isLeft = await oauth.mailboxAddress(tokens.accessToken).then(
      (address) => giveBack(address, token),
      () => true,
    );
    return isLeft ? 'missing_send_kept' : 'missing_send';
  }
  const address = await oauth.mailboxAddress(tokens.accessToken);
  if (!tokens.refreshToken) {
    await giveBack(address, token);
    return 'error';
  }
  const sealed = sealTokens(userId, tokens, now);

  const outcome = await inTransaction(async (tx) => {
    await lockKey(tx, `mailbox-user:${userId}`);
    await lockKey(tx, `mailbox-address:${address}`);
    const owner = await ownerOfAddress(tx, address);
    if (owner !== null && owner !== userId) return 'in_use';
    const current = await loadLiveMailbox(userId, tx);
    if (current && current.address !== address) return 'other_address';
    const id = await upsertMailbox(tx, {
      userId,
      address,
      refreshTokenSealed: sealed.refreshTokenSealed ?? null,
      accessTokenSealed: sealed.accessTokenSealed,
      accessTokenExpiresAt: sealed.accessTokenExpiresAt,
      connectedAt: now,
    });
    await recordAudit(
      {
        actorUserId: userId,
        action: 'mailbox.connected',
        subjectType: 'mailbox',
        subjectId: id,
      },
      tx,
    );
    return 'connected';
  });
  if (outcome === 'other_address' && (await giveBack(address, token))) return 'other_address_kept';
  return outcome;
}

/**
 * Access that is not going to be used is given back to Google. Not when the address is
 * someone's live mailbox: Google would end that connection too. True when Google could not
 * be told, so access nobody uses is still listed there.
 */
async function giveBack(address: string, token: string): Promise<boolean> {
  return inTransaction(async (tx) => {
    // Held while Google is asked, so the address cannot be connected in between.
    await lockKey(tx, `mailbox-address:${address}`);
    if ((await ownerOfAddress(tx, address)) !== null) return false;
    try {
      await google().revoke(token);
      return false;
    } catch (error) {
      getLogger().warn('mailbox.give_back_failed', { err: error });
      return true;
    }
  });
}

/** The candidate's connected mailbox, or null. */
export async function getMailbox(userId: number): Promise<MailboxView | null> {
  const row = await loadLiveMailbox(userId);
  if (!row || row.status === 'disconnected') return null;
  return { id: row.id, address: row.address, status: row.status, connectedAt: row.connectedAt };
}

/**
 * End the connection. Google is asked first, while the token is still here; whatever it
 * answers, the tokens are then erased, together with whatever `cleanUp` removes, in one
 * transaction.
 */
export async function disconnectMailbox(
  userId: number,
  cleanUp: (tx: DbOrTx, mailboxId: number, now: Date) => Promise<void>,
): Promise<DisconnectResult> {
  const row = await loadLiveMailbox(userId);
  if (!row) return 'not_connected';
  let isTold = row.refreshTokenSealed === null;
  const token = openRefreshToken(row);
  if (token) {
    try {
      await google().revoke(token);
      isTold = true;
    } catch (error) {
      getLogger().warn('mailbox.revoke_failed', { mailboxId: row.id, err: error });
    }
  }
  return inTransaction(async (tx) => {
    await lockKey(tx, `mailbox-user:${userId}`);
    const current = await lockLiveMailbox(tx, userId);
    if (!current) return 'not_connected';
    const now = new Date();
    await updateMailbox(tx, current.id, {
      status: 'disconnected',
      refreshTokenSealed: null,
      accessTokenSealed: null,
      accessTokenExpiresAt: null,
      disconnectedAt: now,
    });
    await cleanUp(tx, current.id, now);
    const result = isTold ? ('revoked' as const) : ('not_told' as const);
    await recordAudit(
      {
        actorUserId: userId,
        action: 'mailbox.disconnected',
        subjectType: 'mailbox',
        subjectId: current.id,
        detail: { google: result },
      },
      tx,
    );
    return result;
  });
}
