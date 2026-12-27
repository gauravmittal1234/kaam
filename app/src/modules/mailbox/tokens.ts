import { GMAIL_SCOPES, GoogleError, GoogleOAuth, type GoogleTokens } from '@/adapters/google/oauth';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { openToken, sealToken } from '@/lib/crypto/token-box';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { MailNotConnectedError } from '@/ports/mail';
import {
  inTransaction,
  loadLiveMailbox,
  lockLiveMailbox,
  updateMailbox,
  type MailboxRow,
} from './queries';

/** Tells the candidate, once, that the connection ended. Outreach has the handler. */
export const MAILBOX_ENDED_JOB = 'mailbox.connection_ended';

/** A token this close to its end is replaced before it is used. */
const SPARE_MS = 60_000;

/** Google, as configured. Refuses where no Google client is set. */
export function google(): GoogleOAuth {
  const config = getConfig().google;
  if (!config) throw errors.conflict('Connecting Gmail is not set up here.');
  return new GoogleOAuth(config);
}

const seal = (userId: number, purpose: 'gmail.refresh' | 'gmail.access', token: string) =>
  sealToken(getConfig().tokenKeys, token, { userId, purpose });
const open = (userId: number, purpose: 'gmail.refresh' | 'gmail.access', sealed: string | null) =>
  sealed === null ? null : openToken(getConfig().tokenKeys, sealed, { userId, purpose });

export const openRefreshToken = (row: MailboxRow) =>
  open(row.userId, 'gmail.refresh', row.refreshTokenSealed);

export function sealTokens(userId: number, tokens: GoogleTokens, now: Date) {
  return {
    ...(tokens.refreshToken
      ? { refreshTokenSealed: seal(userId, 'gmail.refresh', tokens.refreshToken) }
      : {}),
    accessTokenSealed: seal(userId, 'gmail.access', tokens.accessToken),
    accessTokenExpiresAt: new Date(now.getTime() + tokens.expiresInSeconds * 1000),
  };
}

function usable(row: MailboxRow, refused: string | undefined): string | null {
  if (!row.accessTokenExpiresAt || row.accessTokenExpiresAt.getTime() - Date.now() < SPARE_MS) {
    return null;
  }
  const token = open(row.userId, 'gmail.access', row.accessTokenSealed);
  return token === refused ? null : token;
}

async function needsReconnect(
  tx: DbOrTx,
  row: MailboxRow,
  patch: { refreshTokenSealed?: null } = {},
): Promise<void> {
  await updateMailbox(tx, row.id, {
    status: 'needs_reconnect',
    accessTokenSealed: null,
    accessTokenExpiresAt: null,
    ...patch,
  });
  await recordAudit(
    {
      actorUserId: null,
      action: 'mailbox.needs_reconnect',
      subjectType: 'mailbox',
      subjectId: row.id,
    },
    tx,
  );
  // Queued with the change: they are told if, and only if, the connection has ended.
  await enqueueIn(tx, MAILBOX_ENDED_JOB, { mailboxId: row.id }, { maxAttempts: 3 });
}

export interface AccessOptions {
  /** A token Gmail has just refused: do not hand it out again. */
  refused?: string;
  /** Only this mailbox will do; if another is connected now, there is no connection. */
  mailboxId?: number;
}

/**
 * A current access token for a candidate's mailbox. Throws `MailNotConnectedError` when
 * there is none to be had without the candidate.
 *
 * The web server and the worker share one stored token. When it has run out, the mailbox
 * row is locked for the length of the refresh, so callers that arrive together make one
 * request to Google and all get its result.
 */
export async function accessTokenFor(userId: number, options: AccessOptions = {}): Promise<string> {
  const check = (row: MailboxRow | null): MailboxRow => {
    const isWanted = options.mailboxId === undefined || row?.id === options.mailboxId;
    if (!row || row.status !== 'connected' || !isWanted) throw new MailNotConnectedError();
    return row;
  };
  const cached = usable(check(await loadLiveMailbox(userId)), options.refused);
  if (cached) return cached;

  const token = await inTransaction(async (tx) => {
    const row = check(await lockLiveMailbox(tx, userId));
    // Someone else may have refreshed it while this call waited for the row.
    const fresh = usable(row, options.refused);
    if (fresh) return fresh;
    const refreshToken = openRefreshToken(row);
    if (!refreshToken) {
      await needsReconnect(tx, row);
      return null;
    }
    let tokens: GoogleTokens;
    try {
      tokens = await google().refresh(refreshToken);
    } catch (error) {
      if (error instanceof GoogleError && error.kind === 'invalid_grant') {
        await needsReconnect(tx, row, { refreshTokenSealed: null });
        // Returned, not thrown: throwing here would undo what was just written.
        return null;
      }
      if (error instanceof GoogleError && error.kind === 'misconfigured') {
        getLogger().error('mailbox.google_setup', { reason: error.reason });
      }
      throw error;
    }
    const { scopes } = tokens;
    if (scopes && !Object.values(GMAIL_SCOPES).every((scope) => scopes.includes(scope))) {
      await needsReconnect(tx, row);
      return null;
    }
    // Google does not send the refresh token again. Sealing the one we have once more moves
    // it to the current key after a key change.
    await updateMailbox(
      tx,
      row.id,
      sealTokens(
        userId,
        { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken },
        new Date(),
      ),
    );
    return tokens.accessToken;
  });
  if (token === null) throw new MailNotConnectedError();
  return token;
}

/**
 * Gmail refused this token for good. The candidate has to connect again, unless the token
 * has been replaced in the meantime.
 */
export async function markRefused(userId: number, token: string): Promise<void> {
  await inTransaction(async (tx) => {
    const row = await lockLiveMailbox(tx, userId);
    if (!row || row.status !== 'connected') return;
    if (open(userId, 'gmail.access', row.accessTokenSealed) !== token) return;
    await needsReconnect(tx, row);
  });
}
