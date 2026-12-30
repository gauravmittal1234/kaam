import { first, inSqlTransaction, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { listRefundsToSend, postRefundSent } from '@/modules/ledger';
import type { StaffQueue } from '@/modules/staff';

/**
 * Payments a person has to look at. The modules that move money write here what they could not
 * finish by themselves, and take it off again when a later try works. Nothing here moves money,
 * and nothing here names a person.
 */

export type PaymentProblemKind =
  /** The payment service said it was paid, and its records do not show the money. */
  | 'paid_no_pass'
  /** Money that is owed back did not go. */
  | 'refund_failed'
  /** Money Rolish pays an insider did not go. */
  | 'payout_failed';
export type SettledHow = 'by_itself' | 'tried_again' | 'sent_by_hand' | 'nothing_owed';

export interface PaymentProblem {
  id: number;
  kind: PaymentProblemKind;
  reference: string;
  detail: string;
  tries: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

/** Our own payment adapter's errors hold a status and a code. Any other may hold anything. */
export const plainReason = (error: unknown): string =>
  error instanceof Error && error.name === 'RazorpayError'
    ? error.message
    : 'It did not work, and the reason is in the log.';

export async function noteProblem(
  kind: PaymentProblemKind,
  reference: string,
  detail: string,
  now: Date = new Date(),
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO payment_problems (kind, reference, detail, first_seen_at, last_seen_at)
     VALUES ($1, $2, $3, $4, $4)
     ON CONFLICT (kind, reference) WHERE settled_at IS NULL
     DO UPDATE SET detail = excluded.detail, last_seen_at = excluded.last_seen_at,
       tries = payment_problems.tries + 1, updated_at = now()`,
    [kind, reference, detail.slice(0, 200), now],
  );
}

/** It is right now. Without an open problem this changes nothing. */
export async function settleProblem(
  kind: PaymentProblemKind,
  reference: string,
  how: SettledHow = 'by_itself',
  by = 'system',
  now: Date = new Date(),
): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE payment_problems SET settled_at = $3, settled_by = $4, settled_how = $5,
       updated_at = now()
     WHERE kind = $1 AND reference = $2 AND settled_at IS NULL`,
    [kind, reference, now, by, how],
  );
  return (rowCount ?? 0) > 0;
}

const COLUMNS = `id, kind, reference, detail, tries, first_seen_at AS "firstSeenAt",
  last_seen_at AS "lastSeenAt"`;

/** The open ones, who waits longest first. */
export async function listPaymentProblems(): Promise<PaymentProblem[]> {
  const { rows } = await sqlPool().query<PaymentProblem>(
    `SELECT ${COLUMNS} FROM payment_problems WHERE settled_at IS NULL
     ORDER BY first_seen_at, id LIMIT 500`,
  );
  return rows;
}

export async function getOpenProblem(id: number): Promise<PaymentProblem | null> {
  return first(
    await sqlPool().query<PaymentProblem>(
      `SELECT ${COLUMNS} FROM payment_problems WHERE id = $1 AND settled_at IS NULL`,
      [id],
    ),
  );
}

/** Tries one kind of thing again. Says what came of it, or throws why it did not work. */
export type ProblemFixer = (problem: PaymentProblem, now: Date) => Promise<string>;

/** `fixers` go by the first word of the reference: "pass" for "pass:1004". */
export async function retryProblem(
  id: number,
  {
    by,
    fixers,
    now = new Date(),
  }: { by: string; fixers: Record<string, ProblemFixer>; now?: Date },
): Promise<string> {
  const problem = await getOpenProblem(id);
  if (!problem) throw errors.conflict('This is settled already.');
  const fix = fixers[problem.reference.split(':')[0] ?? ''];
  if (!fix) {
    throw errors.conflict('This cannot be tried from here. Look in the payment dashboard.');
  }
  const outcome = await fix(problem, now);
  await settleProblem(problem.kind, problem.reference, 'tried_again', by, now);
  return outcome;
}

/**
 * A person saw to it outside Rolish. A refund or a payout they sent by hand is written down as
 * sent, or it would go a second time.
 */
export async function settleByHand(
  id: number,
  how: Extract<SettledHow, 'sent_by_hand' | 'nothing_owed'>,
  {
    by,
    markPayout,
    now = new Date(),
  }: {
    by: string;
    /** Writes a payout down as sent. It belongs to the module that made it. */
    markPayout?: (tx: Sql, reference: string, now: Date) => Promise<void>;
    now?: Date;
  },
): Promise<void> {
  const problem = await getOpenProblem(id);
  if (!problem) throw errors.conflict('This is settled already.');
  const { kind, reference } = problem;
  if (kind === 'refund_failed') {
    const about = reference.split(':')[0] ?? '';
    const waiting = (await listRefundsToSend(about, 500)).filter(
      (one) => one.reference === reference,
    );
    if (how === 'nothing_owed' && waiting.length > 0) {
      throw errors.conflict('This refund is decided and still owed. Send it, then say so here.');
    }
    await inSqlTransaction(async (tx) => {
      for (const refund of waiting) await postRefundSent(tx, refund, now);
    });
  }
  if (kind === 'payout_failed' && how === 'sent_by_hand') {
    if (!markPayout) throw errors.conflict('This payout cannot be written down from here.');
    await inSqlTransaction((tx) => markPayout(tx, reference, now));
  }
  await settleProblem(kind, reference, how, by, now);
}

/** Shared with the alerts. */
export const paymentProblemsQueue: StaffQueue = {
  key: 'payment_problems',
  label: 'Payments that need a person',
  quietMinutes: 30,
  load: async () =>
    (await listPaymentProblems()).map(({ id, firstSeenAt }) => ({
      id,
      since: firstSeenAt,
      clocks: [],
    })),
};
