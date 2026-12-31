import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, max } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb, type DbOrTx } from '@/lib/db';
import { emailChanges, type User } from '@/lib/db/schema';
import { builderOn, first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { findStaffByEmail } from './staff';

/**
 * The way back after a change of the sign-in email.
 *
 * An open session is enough to move an account, because people lose a mailbox. So the address
 * before gets a link that puts the account back, for seven days:
 * - The token is random and used once; only its hash is kept. Opening the link changes nothing.
 * - The first address of a chain wins. Using a link ends the ones of later changes, never the ones
 *   of earlier changes, so nobody can move an account out of its first owner's reach.
 * - While a link is open the account cannot be deleted (see `account-deletion`).
 */

export const WAY_BACK_DAYS = 7;
const WAY_BACK_MS = WAY_BACK_DAYS * 24 * 60 * 60 * 1000;
const SHAPE = /^[\w-]{43}$/;

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/** An address no mail reaches and nobody can sign in with. The account under it stays whole. */
export const heldAddress = (userId: number) => `held-${userId}@account.invalid`;

/** Write the change down, in its transaction. The token goes into the email and nowhere else. */
export async function openWayBack(
  tx: DbOrTx,
  user: Pick<User, 'id' | 'email'>,
  now: Date,
): Promise<{ token: string; until: Date }> {
  const token = randomBytes(32).toString('base64url');
  const until = new Date(now.getTime() + WAY_BACK_MS);
  await tx.insert(emailChanges).values({
    userId: user.id,
    fromEmail: user.email,
    tokenHash: hashOf(token),
    expiresAt: until,
    createdAt: now,
    updatedAt: now,
  });
  return { token, until };
}

/** Until when an address before can still take this account back. Null: none can. */
export async function wayBackUntil(tx: DbOrTx, userId: number, now: Date): Promise<Date | null> {
  const [row] = await tx
    .select({ until: max(emailChanges.expiresAt) })
    .from(emailChanges)
    .where(
      and(
        eq(emailChanges.userId, userId),
        isNull(emailChanges.usedAt),
        gt(emailChanges.expiresAt, now),
      ),
    );
  return row?.until ?? null;
}

/**
 * An address before is kept only while it can be used: then the change goes, and with it what else
 * Rolish still knows the address by, its sign-in codes and its place on the waitlist. An address
 * that opens an account, or can still take one back, keeps them. `erased`: a deleted account,
 * whose ways back end now.
 */
export async function dropEndedWaysBack(now: Date, erased: number | null = null): Promise<void> {
  await sqlPool().query(
    `WITH ended AS (
       DELETE FROM email_changes WHERE expires_at <= $1 OR user_id = $2
       RETURNING from_email, created_at, expires_at
     ), gone AS (
       SELECT * FROM ended e
       WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.email = e.from_email AND u.deleted_at IS NULL)
         AND NOT EXISTS (
           SELECT 1 FROM email_changes c WHERE c.from_email = e.from_email AND c.used_at IS NULL
             AND c.expires_at > $1 AND c.user_id IS DISTINCT FROM $2)
     ), codes AS (
       DELETE FROM login_codes l USING gone g
       WHERE l.email = g.from_email AND l.created_at <= g.expires_at
     ), mail AS (
       DELETE FROM dev_mail m USING gone g
       WHERE m.to_address = g.from_email AND m.created_at <= g.expires_at
     )
     DELETE FROM waitlist_entries w USING gone g
     WHERE w.email = g.from_email AND w.created_at <= g.created_at`,
    [now, erased],
  );
}

/** For the page the link opens. It only looks. */
export async function readWayBack(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<'open' | 'dead'> {
  if (!SHAPE.test(token)) return 'dead';
  const [row] = await getDb()
    .select({ id: emailChanges.id })
    .from(emailChanges)
    .where(
      and(
        eq(emailChanges.tokenHash, hashOf(token)),
        isNull(emailChanges.usedAt),
        gt(emailChanges.expiresAt, now),
      ),
    )
    .limit(1);
  return row ? 'open' : 'dead';
}

interface Change {
  id: number;
  user_id: number;
  from_email: string;
  created_at: Date;
}

/** Ends every connection of an account to something outside the browser session. */
export type Disconnect = (tx: Sql, userId: number, now: Date) => Promise<void>;

interface Outcome {
  to: string;
  from: string;
  /** The address opens the account again, or the account is kept out of everybody's hands. */
  isHeld: boolean;
  /** A newer account at the address was set aside. */
  hasNewer: boolean;
}

/**
 * The press. The account goes back to the address the link was sent to, and everybody is out of it.
 *
 * That address may have an account of its own by now. A candidate's, made after the change, is
 * set aside whole under an address nobody can use. Anything else there (staff, a hiring account,
 * one older than the change) keeps the address, and the account coming back is set aside instead:
 * out of the reach of whoever moved it, and given back by hand.
 */
export async function takeWayBack(
  token: string,
  disconnect: Disconnect,
  { now = new Date() }: { now?: Date } = {},
): Promise<'done' | 'dead'> {
  if (!SHAPE.test(token)) return 'dead';
  const outcome = await inSqlTransaction((tx) => putBack(tx, hashOf(token), disconnect, now));
  if (!outcome) return 'dead';
  await tell(outcome);
  return 'done';
}

async function putBack(
  tx: Sql,
  tokenHash: string,
  disconnect: Disconnect,
  now: Date,
): Promise<Outcome | null> {
  const found = first(
    await tx.query<Change>('SELECT id, user_id FROM email_changes WHERE token_hash = $1', [
      tokenHash,
    ]),
  );
  if (!found) return null;
  // The lock of a change: neither can happen in the middle of the other.
  await lockKey(tx, `change-email:${found.user_id}`);
  const change = first(
    await tx.query<Change>(
      `SELECT id, user_id, from_email, created_at FROM email_changes
       WHERE id = $1 AND used_at IS NULL AND expires_at > $2 FOR UPDATE`,
      [found.id, now],
    ),
  );
  const user = first(
    await tx.query<{ id: number; email: string }>(
      'SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL',
      [found.user_id],
    ),
  );
  if (!change || !user) return null;
  // Nobody signs in with either address, or makes an account there, until this is done.
  for (const email of [...new Set([user.email, change.from_email])].sort())
    await lockKey(tx, `signin:email:${email}`);

  const isStaff = (await findStaffByEmail(builderOn(tx), change.from_email)) !== null;
  const there = first(
    await tx.query<{ id: number; kind: string; created_at: Date }>(
      'SELECT id, kind, created_at FROM users WHERE email = $1 AND id <> $2 FOR UPDATE',
      [change.from_email, user.id],
    ),
  );
  const isNewer =
    there !== null && there.kind === 'candidate' && there.created_at >= change.created_at;
  const isHeld = isStaff || (there !== null && !isNewer);
  if (!isHeld && there) {
    await leave(tx, there.id, disconnect, now);
    await setEmail(tx, there.id, heldAddress(there.id), now);
    await note(tx, there.id, 'account.set_aside');
  }
  await leave(tx, user.id, disconnect, now);
  await setEmail(tx, user.id, isHeld ? heldAddress(user.id) : change.from_email, now);
  await tx.query(
    `UPDATE email_changes SET used_at = $3, updated_at = $3
     WHERE user_id = $1 AND id >= $2 AND used_at IS NULL`,
    [user.id, change.id, now],
  );
  await note(tx, user.id, isHeld ? 'account.held' : 'account.email_put_back');
  return { to: change.from_email, from: user.email, isHeld, hasNewer: isNewer };
}

const setEmail = (tx: Sql, userId: number, email: string, now: Date) =>
  tx.query('UPDATE users SET email = $2, updated_at = $3 WHERE id = $1', [userId, email, now]);

const note = (tx: Sql, userId: number, action: string) =>
  recordAudit({ action, subjectType: 'user', subjectId: userId }, builderOn(tx));

/** Everybody out: sessions, what is connected, and codes that wait to be typed. */
async function leave(tx: Sql, userId: number, disconnect: Disconnect, now: Date): Promise<void> {
  await tx.query(
    'UPDATE sessions SET revoked_at = $2, updated_at = $2 WHERE user_id = $1 AND revoked_at IS NULL',
    [userId, now],
  );
  await tx.query(
    `UPDATE login_codes SET consumed_at = $2, updated_at = $2
     WHERE consumed_at IS NULL AND (user_id = $1
       OR (purpose = 'delete_account' AND email = (SELECT email FROM users WHERE id = $1)))`,
    [userId, now],
  );
  await disconnect(tx, userId, now);
}

async function tell({ to, from, isHeld, hasNewer }: Outcome): Promise<void> {
  const { appName, waitlist } = getConfig();
  const write = waitlist.contactEmail ? `write to ${waitlist.contactEmail}` : 'write to us';
  const everybody = 'Everybody was signed out, and AI apps and browsers were disconnected.';
  const send = (address: string, subject: string, body: string) =>
    getPorts()
      .notify.send({ channel: 'email', to: address, subject, body })
      .catch((error: unknown) => getLogger().error('account.email_notice_failed', { err: error }));
  await send(
    to,
    isHeld ? `Your ${appName} account is safe` : `Your ${appName} account is back`,
    isHeld
      ? `${everybody} Nobody can open the account now.\n\nThis address already signs in to another ${appName} account, so we could not put it back by ourselves. Please ${write} from this address and we give it back to you.`
      : `It signs in with this address again. ${everybody}\n\nSign in, then look through your profile, your preferences, your connected mailbox and what waits to be sent: whoever was there may have changed them.${
          hasNewer
            ? `\n\nThe newer account you made with this address is set aside. Nothing in it is deleted. If you want something from it, ${write}.`
            : ''
        }`,
  );
  await send(
    from,
    `This address no longer opens a ${appName} account`,
    `The address the account had before asked for it back, so it does not sign in with this one any more. ${everybody}\n\nIf that is wrong, ${write}.`,
  );
}
