import { first, sqlPool, type Sql } from '@/lib/db/tx';

/** All database access for payouts and an insider's earnings. */

export type PayoutKind = 'upi' | 'bank';
export type PayoutStatus = 'sending' | 'sent' | 'failed' | 'sent_by_hand';

export interface PayoutDetailsRow {
  kind: PayoutKind;
  sealed: string;
  shown: string;
  changedAt: Date;
}

export interface PayoutRow {
  id: number;
  userId: number;
  amountPaise: number;
  status: PayoutStatus;
  sealed: string | null;
  kind: PayoutKind;
  shown: string;
  isLive: boolean;
  createdAt: Date;
  sentAt: Date | null;
  failedAt: Date | null;
}

/**
 * Whether a ledger entry is about real money: test sessions and test payouts stay apart from real
 * ones for ever, or a test balance would one day be paid with real money. `$n` is the parameter.
 */
const isLiveSql = (n: number) => `(CASE split_part(t.reference, ':', 1)
    WHEN 'session' THEN (SELECT s.is_live FROM insider_sessions s
                         WHERE s.id::text = split_part(t.reference, ':', 2))
    ELSE (SELECT o.is_live FROM insider_payouts o
          WHERE o.id::text = split_part(t.reference, ':', 2)) END) = $${n}`;

/**
 * What is owed to one insider now, and how much of it was earned by `until` and not sent since. A
 * payout counts whenever it was made, so that this week's earnings do not go out with last week's.
 */
export async function loadOwed(
  tx: Sql,
  userId: number,
  { isLive, until }: { isLive: boolean; until: Date },
): Promise<{ nowPaise: number; duePaise: number }> {
  const row = first(
    await tx.query<{ now: string; due: string }>(
      `SELECT coalesce(-sum(e.amount_paise), 0)::text AS now,
              coalesce(-sum(e.amount_paise) FILTER (
                WHERE t.occurred_at <= $3 OR t.reference LIKE 'payout:%'), 0)::text AS due
       FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
       WHERE e.account = 'insider_payable' AND e.user_id = $1 AND ${isLiveSql(2)}`,
      [userId, isLive, until],
    ),
  );
  return { nowPaise: Number(row?.now ?? 0), duePaise: Number(row?.due ?? 0) };
}

/** Everyone who is owed something, whether or not they can be paid today. */
export async function loadOwedPeople(isLive: boolean): Promise<number[]> {
  const { rows } = await sqlPool().query<{ userId: number }>(
    `SELECT e.user_id AS "userId"
     FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
     WHERE e.account = 'insider_payable' AND ${isLiveSql(1)}
     GROUP BY e.user_id HAVING sum(e.amount_paise) < 0 ORDER BY e.user_id`,
    [isLive],
  );
  return rows.map(({ userId }) => userId);
}

// --- where to send it ------------------------------------------------------------

export async function loadDetails(
  userId: number,
  tx: Sql = sqlPool(),
): Promise<PayoutDetailsRow | null> {
  return first(
    await tx.query<PayoutDetailsRow>(
      `SELECT kind, sealed, shown, changed_at AS "changedAt"
       FROM insider_payout_details WHERE user_id = $1`,
      [userId],
    ),
  );
}

export async function saveDetailsRow(
  tx: Sql,
  {
    userId,
    kind,
    sealed,
    shown,
    now,
  }: Omit<PayoutDetailsRow, 'changedAt'> & { userId: number; now: Date },
): Promise<void> {
  await tx.query(
    `INSERT INTO insider_payout_details (user_id, kind, sealed, shown, changed_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET kind = EXCLUDED.kind, sealed = EXCLUDED.sealed,
       shown = EXCLUDED.shown, changed_at = EXCLUDED.changed_at, updated_at = now()`,
    [userId, kind, sealed, shown, now],
  );
}

export async function deleteDetails(tx: Sql, userId: number): Promise<boolean> {
  const { rowCount } = await tx.query('DELETE FROM insider_payout_details WHERE user_id = $1', [
    userId,
  ]);
  return (rowCount ?? 0) > 0;
}

/** Asked once for each payout day that passes without details. True when it is time to ask. */
export async function claimDetailsNotice(userId: number, since: Date, now: Date): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE insider_profiles SET payout_details_asked_at = $3, updated_at = now()
     WHERE user_id = $1 AND deleted_at IS NULL
       AND (payout_details_asked_at IS NULL OR payout_details_asked_at < $2)`,
    [userId, since, now],
  );
  return (rowCount ?? 0) > 0;
}

export async function loadStanding(tx: Sql, userId: number): Promise<{ isSuspended: boolean }> {
  const row = first(
    await tx.query<{ isSuspended: boolean }>(
      `SELECT suspended_at IS NOT NULL AS "isSuspended" FROM insider_profiles WHERE user_id = $1`,
      [userId],
    ),
  );
  return { isSuspended: row?.isSuspended ?? false };
}

// --- payouts ---------------------------------------------------------------------

const PAYOUT = `o.id, o.user_id AS "userId", o.amount_paise AS "amountPaise", o.status, o.sealed,
  o.kind, o.shown, o.is_live AS "isLive", o.created_at AS "createdAt", o.sent_at AS "sentAt",
  o.failed_at AS "failedAt"`;

export async function insertPayout(
  tx: Sql,
  values: Pick<PayoutRow, 'userId' | 'amountPaise' | 'kind' | 'shown' | 'isLive'> & {
    sealed: string;
    now: Date;
  },
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO insider_payouts (user_id, amount_paise, sealed, kind, shown, is_live, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      values.userId,
      values.amountPaise,
      values.sealed,
      values.kind,
      values.shown,
      values.isLive,
      values.now,
    ],
  );
  return (rows[0] as { id: number }).id;
}

export async function loadPayout(id: number, tx: Sql = sqlPool()): Promise<PayoutRow | null> {
  return first(
    await tx.query<PayoutRow>(`SELECT ${PAYOUT} FROM insider_payouts o WHERE o.id = $1`, [id]),
  );
}

export async function lockPayout(tx: Sql, id: number): Promise<PayoutRow | null> {
  return first(
    await tx.query<PayoutRow>(
      `SELECT ${PAYOUT} FROM insider_payouts o WHERE o.id = $1 FOR UPDATE`,
      [id],
    ),
  );
}

export async function loadPayoutsOf(
  userId: number,
  isLive: boolean,
  limit: number,
  tx: Sql = sqlPool(),
): Promise<PayoutRow[]> {
  const { rows } = await tx.query<PayoutRow>(
    `SELECT ${PAYOUT} FROM insider_payouts o WHERE o.user_id = $1 AND o.is_live = $2
     ORDER BY o.id DESC LIMIT $3`,
    [userId, isLive, limit],
  );
  return rows;
}

export async function loadPayouts(limit: number): Promise<PayoutRow[]> {
  const { rows } = await sqlPool().query<PayoutRow>(
    `SELECT ${PAYOUT} FROM insider_payouts o ORDER BY o.id DESC LIMIT $1`,
    [limit],
  );
  return rows;
}

export async function loadSendingIds(limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM insider_payouts WHERE status = 'sending' ORDER BY id LIMIT $1`,
    [limit],
  );
  return rows.map(({ id }) => id);
}

/** The bank has answered, so the sealed destination goes. */
export async function finishPayout(
  tx: Sql,
  id: number,
  {
    status,
    payoutId,
    now,
  }: { status: Exclude<PayoutStatus, 'sending'>; payoutId: string | null; now: Date },
): Promise<void> {
  await tx.query(
    `UPDATE insider_payouts SET status = $2::text, payout_id = coalesce($3, payout_id), sealed = NULL,
       sent_at = CASE WHEN $2::text IN ('sent', 'sent_by_hand') THEN $4::timestamptz ELSE sent_at END,
       failed_at = CASE WHEN $2::text = 'failed' THEN $4::timestamptz ELSE failed_at END, updated_at = now()
     WHERE id = $1`,
    [id, status, payoutId, now],
  );
}

// --- earnings --------------------------------------------------------------------

export interface EarningRow {
  reference: string;
  kind: string;
  at: Date;
  /** What the candidate paid. Zero for a correction and for a payout. */
  paidPaise: number;
  refundPaise: number;
  /** Added to the insider's balance, or taken off it. */
  amountPaise: number;
}

/** Everything that changed one insider's balance between two moments, oldest first. */
export async function loadEarnings(
  userId: number,
  isLive: boolean,
  { from, to }: { from: Date; to: Date },
): Promise<EarningRow[]> {
  const { rows } = await sqlPool().query<EarningRow>(
    `SELECT t.reference, t.kind, t.occurred_at AS at,
       coalesce(sum(e.amount_paise) FILTER (WHERE e.account = 'unearned'), 0)::int AS "paidPaise",
       coalesce(-sum(e.amount_paise) FILTER (WHERE e.account = 'refunds_due'), 0)::int
         AS "refundPaise",
       -sum(e.amount_paise) FILTER (WHERE e.account = 'insider_payable')::int AS "amountPaise"
     FROM ledger_transactions t JOIN ledger_entries e ON e.ledger_transaction_id = t.id
     WHERE t.occurred_at >= $3 AND t.occurred_at < $4 AND ${isLiveSql(2)}
       AND EXISTS (SELECT 1 FROM ledger_entries mine WHERE mine.ledger_transaction_id = t.id
                   AND mine.account = 'insider_payable' AND mine.user_id = $1)
     GROUP BY t.id ORDER BY t.occurred_at, t.id`,
    [userId, isLive, from, to],
  );
  return rows;
}

/** The first moment anything was added, to know which months have a statement. */
export async function loadFirstEarning(userId: number, isLive: boolean): Promise<Date | null> {
  const row = first(
    await sqlPool().query<{ at: Date | null }>(
      `SELECT min(t.occurred_at) AS at FROM ledger_transactions t
       JOIN ledger_entries e ON e.ledger_transaction_id = t.id
       WHERE e.account = 'insider_payable' AND e.user_id = $1 AND ${isLiveSql(2)}`,
      [userId, isLive],
    ),
  );
  return row?.at ?? null;
}

/** Payouts of sessions that are booked or over and not settled yet. */
export async function loadComing(
  userId: number,
  isLive: boolean,
): Promise<{ sessions: number; payoutPaise: number }> {
  const row = first(
    await sqlPool().query<{ sessions: number; payoutPaise: number }>(
      `SELECT count(*)::int AS sessions, coalesce(sum(payout_paise), 0)::int AS "payoutPaise"
       FROM insider_sessions
       WHERE insider_user_id = $1 AND status = 'confirmed' AND is_live = $2`,
      [userId, isLive],
    ),
  );
  return row ?? { sessions: 0, payoutPaise: 0 };
}

export interface OwedPerson {
  userId: number;
  insiderId: number | null;
  firstName: string | null;
  isSuspended: boolean;
  kind: PayoutKind | null;
  shown: string | null;
  changedAt: Date | null;
}

/** For staff: who they are, by the first name they gave, and the last characters of the details. */
export async function loadOwedPersons(userIds: number[]): Promise<OwedPerson[]> {
  const { rows } = await sqlPool().query<OwedPerson>(
    `SELECT u.id AS "userId", p.id AS "insiderId", p.first_name AS "firstName",
       p.suspended_at IS NOT NULL AS "isSuspended", d.kind, d.shown, d.changed_at AS "changedAt"
     FROM users u LEFT JOIN insider_profiles p ON p.user_id = u.id
     LEFT JOIN insider_payout_details d ON d.user_id = u.id
     WHERE u.id = ANY($1::int[]) ORDER BY u.id`,
    [userIds],
  );
  return rows;
}
