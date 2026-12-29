import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@/lib/db';
import { first, sqlPool, type Sql } from '@/lib/db/tx';

export const WAITLIST_KINDS = ['candidate', 'hiring', 'insider'] as const;
export type WaitlistKind = (typeof WAITLIST_KINDS)[number];

// --- requests, for the limits -------------------------------------------------------

export interface RequestCounts {
  mailsToAddress: number;
  lastMailAt: Date | null;
  /** Of the same kind (joining or leaving). For an unknown network: all that are unknown. */
  fromNetwork: number;
  fromAll: number;
}

export async function countRequests(
  tx: Sql,
  who: { emailHash: string; ipHash: string | null; isLeaving: boolean },
  since: { day: Date; hour: Date },
): Promise<RequestCounts> {
  const row = first(
    await tx.query<RequestCounts>(
      `SELECT
         count(*) FILTER (WHERE email_hash = $1 AND has_mail)::int AS "mailsToAddress",
         max(created_at) FILTER (WHERE email_hash = $1 AND has_mail) AS "lastMailAt",
         count(*) FILTER (WHERE is_leaving = $5 AND created_at > $4
           AND ip_hash IS NOT DISTINCT FROM $2)::int AS "fromNetwork",
         count(*) FILTER (WHERE is_leaving = $5 AND created_at > $4)::int AS "fromAll"
       FROM waitlist_requests WHERE created_at > $3`,
      [who.emailHash, who.ipHash, since.day, since.hour, who.isLeaving],
    ),
  );
  return row as RequestCounts;
}

export async function insertRequest(
  tx: Sql,
  request: {
    emailHash: string;
    ipHash: string | null;
    isLeaving: boolean;
    hasMail: boolean;
    now: Date;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO waitlist_requests (email_hash, ip_hash, is_leaving, has_mail, created_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [request.emailHash, request.ipHash, request.isLeaving, request.hasMail, request.now],
  );
}

// --- entries ------------------------------------------------------------------------

export interface NewEntry {
  email: string;
  name: string;
  kind: WaitlistKind;
  wanted: string | null;
  noticeVersion: string;
  noticeLegalName: string | null;
  now: Date;
  confirmExpiresAt: Date;
}

/** New, or the newest details of an entry nobody has confirmed. A confirmed one never changes. */
export async function saveUnconfirmed(tx: Sql, entry: NewEntry): Promise<void> {
  await tx.query(
    `INSERT INTO waitlist_entries (email, name, kind, wanted, notice_version, notice_legal_name,
       consented_at, confirm_expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7)
     ON CONFLICT (email) DO UPDATE SET name = excluded.name, kind = excluded.kind,
       wanted = excluded.wanted, notice_version = excluded.notice_version,
       notice_legal_name = excluded.notice_legal_name, consented_at = excluded.consented_at,
       confirm_expires_at = excluded.confirm_expires_at, updated_at = now(),
       -- An earlier link agreed to earlier details.
       confirm_token_hash = NULL
     WHERE waitlist_entries.confirmed_at IS NULL`,
    [
      entry.email,
      entry.name,
      entry.kind,
      entry.wanted,
      entry.noticeVersion,
      entry.noticeLegalName,
      entry.now,
      entry.confirmExpiresAt,
    ],
  );
}

export interface MailEntry {
  id: number;
  noticeVersion: string;
  email: string;
  createdAt: Date;
  confirmedAt: Date | null;
  confirmExpiresAt: Date;
}

export async function findEntryId(tx: Sql, email: string): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>('SELECT id FROM waitlist_entries WHERE email = $1', [email]),
  );
  return row?.id ?? null;
}

export async function loadForMail(tx: Sql, id: number): Promise<MailEntry | null> {
  return first(
    await tx.query<MailEntry>(
      `SELECT id, email, notice_version AS "noticeVersion", created_at AS "createdAt",
         confirmed_at AS "confirmedAt",
         confirm_expires_at AS "confirmExpiresAt"
       FROM waitlist_entries WHERE id = $1 FOR UPDATE`,
      [id],
    ),
  );
}

export async function setTokens(
  tx: Sql,
  id: number,
  tokens: { confirmHash: string | null; leaveHash: string },
): Promise<void> {
  await tx.query(
    `UPDATE waitlist_entries SET confirm_token_hash = COALESCE($2, confirm_token_hash),
       leave_token_hash = $3, updated_at = now() WHERE id = $1`,
    [id, tokens.confirmHash, tokens.leaveHash],
  );
}

export interface EntryToConfirm {
  name: string;
  kind: WaitlistKind;
  wanted: string | null;
  noticeVersion: string;
  confirmedAt: Date | null;
  expiresAt: Date;
}

export async function loadByConfirmHash(hash: string): Promise<EntryToConfirm | null> {
  return first(
    await sqlPool().query<EntryToConfirm>(
      `SELECT name, kind, wanted, notice_version AS "noticeVersion",
         confirmed_at AS "confirmedAt", confirm_expires_at AS "expiresAt"
       FROM waitlist_entries WHERE confirm_token_hash = $1`,
      [hash],
    ),
  );
}

/** True when the entry is confirmed now, whether by this call or an earlier one. */
export async function confirm(hash: string, now: Date): Promise<boolean> {
  const result = await sqlPool().query(
    `UPDATE waitlist_entries SET confirmed_at = COALESCE(confirmed_at, $2), updated_at = now()
     WHERE confirm_token_hash = $1 AND (confirmed_at IS NOT NULL OR confirm_expires_at > $2)`,
    [hash, now],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function hasLeaveHash(hash: string): Promise<boolean> {
  return (
    first(
      await sqlPool().query('SELECT id FROM waitlist_entries WHERE leave_token_hash = $1', [hash]),
    ) !== null
  );
}

/** Really deletes the row. `by` is one of three fixed columns, never input. */
export async function deleteEntry(
  by: 'leave_token_hash' | 'id' | 'email',
  value: string | number,
): Promise<number | null> {
  const row = first(
    await sqlPool().query<{ id: number }>(
      `DELETE FROM waitlist_entries WHERE ${by} = $1 RETURNING id`,
      [value],
    ),
  );
  return row?.id ?? null;
}

export async function deleteOld(before: {
  expired: Date;
  joined: Date;
  requests: Date;
}): Promise<{ unconfirmed: number; old: number }> {
  const pool = sqlPool();
  const unconfirmed = await pool.query(
    'DELETE FROM waitlist_entries WHERE confirmed_at IS NULL AND confirm_expires_at <= $1',
    [before.expired],
  );
  const old = await pool.query('DELETE FROM waitlist_entries WHERE created_at <= $1', [
    before.joined,
  ]);
  await pool.query('DELETE FROM waitlist_requests WHERE created_at <= $1', [before.requests]);
  return { unconfirmed: unconfirmed.rowCount ?? 0, old: old.rowCount ?? 0 };
}

// --- for staff ----------------------------------------------------------------------

export interface WaitlistEntry {
  id: number;
  email: string;
  name: string;
  kind: WaitlistKind;
  wanted: string | null;
  noticeVersion: string;
  consentedAt: Date;
  confirmedAt: Date;
  invitedAt: Date | null;
}

const ENTRY = `id, email, name, kind, wanted, notice_version AS "noticeVersion",
  consented_at AS "consentedAt", confirmed_at AS "confirmedAt", invited_at AS "invitedAt"`;

/** Only confirmed entries: a stranger may have typed the details of any other. */
export async function loadConfirmed(limit: number): Promise<WaitlistEntry[]> {
  const { rows } = await sqlPool().query<WaitlistEntry>(
    `SELECT ${ENTRY} FROM waitlist_entries WHERE confirmed_at IS NOT NULL
     ORDER BY id DESC LIMIT $1`,
    [limit],
  );
  return rows;
}

/** Confirmed and not told yet, by who they are. `only`: the addresses that may sign in, or null for all. */
export async function countToInvite(
  only: string[] | null = null,
): Promise<Record<WaitlistKind, number>> {
  const { rows } = await sqlPool().query<{ kind: WaitlistKind; n: number }>(
    `SELECT kind, count(*)::int AS n FROM waitlist_entries
     WHERE confirmed_at IS NOT NULL AND invited_at IS NULL
       AND ($1::text[] IS NULL OR email = ANY($1)) GROUP BY kind`,
    [only],
  );
  const counts = { candidate: 0, hiring: 0, insider: 0 };
  for (const { kind, n } of rows) counts[kind] = n;
  return counts;
}

/** Take the next in line, first come first served. Two presses at once never take the same person. */
export async function markInvited(
  tx: DbOrTx,
  kind: WaitlistKind,
  count: number,
  now: Date,
  only: string[] | null = null,
): Promise<number[]> {
  // Chosen once, in a named query. As a subquery of the update, Postgres may run it again for
  // each row, and more people than were asked for would be told.
  const { rows } = await tx.execute<{ id: number }>(
    sql`WITH next AS MATERIALIZED (
          SELECT id FROM waitlist_entries
          WHERE kind = ${kind} AND confirmed_at IS NOT NULL AND invited_at IS NULL
            AND (${only === null} OR email IN (SELECT jsonb_array_elements_text(${JSON.stringify(only ?? [])}::jsonb)))
          ORDER BY confirmed_at, id LIMIT ${count} FOR UPDATE SKIP LOCKED)
        UPDATE waitlist_entries SET invited_at = ${now.toISOString()}, updated_at = now()
        FROM next WHERE waitlist_entries.id = next.id
        RETURNING waitlist_entries.id`,
  );
  return rows.map((row) => row.id);
}

export async function countEntries(): Promise<{ confirmed: number; unconfirmed: number }> {
  const row = first(
    await sqlPool().query<{ confirmed: number; unconfirmed: number }>(
      `SELECT count(*) FILTER (WHERE confirmed_at IS NOT NULL)::int AS confirmed,
              count(*) FILTER (WHERE confirmed_at IS NULL)::int AS unconfirmed
       FROM waitlist_entries`,
    ),
  );
  return row as { confirmed: number; unconfirmed: number };
}

export async function loadConfirmedIds(limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM waitlist_entries WHERE confirmed_at IS NOT NULL ORDER BY id DESC LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.id);
}
