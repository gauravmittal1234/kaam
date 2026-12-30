import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { LedgerAccount } from './index';

/** All database access for the ledger. Rows are only ever added. */

export async function insertTransaction(
  tx: Sql,
  values: { key: string; kind: string; reference: string; occurredAt: Date },
): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO ledger_transactions (idempotency_key, kind, reference, occurred_at)
       VALUES ($1, $2, $3, $4) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
      [values.key, values.kind, values.reference, values.occurredAt],
    ),
  );
  return row?.id ?? null;
}

export async function insertEntry(
  tx: Sql,
  transactionId: number,
  entry: { account: LedgerAccount; userId: number | null; amountPaise: number },
): Promise<void> {
  await tx.query(
    `INSERT INTO ledger_entries (ledger_transaction_id, account, user_id, amount_paise)
     VALUES ($1, $2, $3, $4)`,
    [transactionId, entry.account, entry.userId, entry.amountPaise],
  );
}

export async function loadTransactionByKey(tx: Sql, key: string) {
  const { rows } = await tx.query<{
    id: number;
    account: LedgerAccount;
    userId: number | null;
    amountPaise: number;
  }>(
    `SELECT t.id, e.account, e.user_id AS "userId", e.amount_paise AS "amountPaise"
     FROM ledger_transactions t JOIN ledger_entries e ON e.ledger_transaction_id = t.id
     WHERE t.idempotency_key = $1 ORDER BY e.id`,
    [key],
  );
  return rows[0] ? { id: rows[0].id, entries: rows } : null;
}

export async function sumAccount(
  filter: { account: LedgerAccount; userId?: number | undefined; reference?: string | undefined },
  tx: Sql = sqlPool(),
): Promise<number> {
  const row = first(
    await tx.query<{ total: string }>(
      `SELECT coalesce(sum(e.amount_paise), 0)::text AS total
       FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
       WHERE e.account = $1 AND ($2::int IS NULL OR e.user_id = $2)
         AND ($3::varchar IS NULL OR t.reference = $3)`,
      [filter.account, filter.userId ?? null, filter.reference ?? null],
    ),
  );
  return Number(row?.total ?? 0);
}

export async function loadTotals(): Promise<{ sumPaise: number; unbalanced: number }> {
  const row = first(
    await sqlPool().query<{ total: string; unbalanced: number }>(
      `SELECT coalesce(sum(total), 0)::text AS total,
              count(*) FILTER (WHERE total <> 0)::int AS unbalanced
       FROM (SELECT sum(amount_paise) AS total FROM ledger_entries
             GROUP BY ledger_transaction_id) AS per_transaction`,
    ),
  );
  return { sumPaise: Number(row?.total ?? 0), unbalanced: row?.unbalanced ?? 0 };
}

export async function loadRefundsToSend(about: string, limit: number) {
  const { rows } = await sqlPool().query<{
    transactionId: number;
    reference: string;
    amountPaise: number;
  }>(
    `SELECT t.id AS "transactionId", t.reference, -e.amount_paise AS "amountPaise"
     FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
     WHERE e.account = 'refunds_due' AND e.amount_paise < 0
       AND split_part(t.reference, ':', 1) = $1
       AND NOT EXISTS (SELECT 1 FROM ledger_transactions p
                       WHERE p.idempotency_key = 'refund:' || t.id || ':paid')
     ORDER BY t.id LIMIT $2`,
    [about, limit],
  );
  return rows;
}

export async function loadRefundsSent(reference: string) {
  const { rows } = await sqlPool().query<{
    transactionId: number;
    reference: string;
    amountPaise: number;
  }>(
    `SELECT t.id AS "transactionId", t.reference, -e.amount_paise AS "amountPaise"
     FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
     WHERE e.account = 'refunds_due' AND e.amount_paise < 0 AND t.reference = $1
       AND EXISTS (SELECT 1 FROM ledger_transactions p
                   WHERE p.idempotency_key = 'refund:' || t.id || ':paid')
     ORDER BY t.id`,
    [reference],
  );
  return rows;
}

export async function loadPayoutLines(userId: number, limit: number) {
  const { rows } = await sqlPool().query<{
    reference: string;
    amountPaise: number;
    occurredAt: Date;
  }>(
    `SELECT t.reference, -e.amount_paise AS "amountPaise", t.occurred_at AS "occurredAt"
     FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.ledger_transaction_id
     WHERE e.account = 'insider_payable' AND e.user_id = $1
     ORDER BY t.occurred_at DESC, e.id DESC LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

export async function countTransactions(tx: Sql, reference: string): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM ledger_transactions WHERE reference = $1',
      [reference],
    ),
  );
  return row?.n ?? 0;
}
