import { getLogger } from '@/lib/logger';
import { inSqlTransaction, type Sql } from '@/lib/db/tx';
import {
  listRefundsToSend,
  postRefundSent,
  postTransaction,
  referenceBalance,
  transactionCount,
} from '@/modules/ledger';
import { noteProblem, plainReason, settleProblem } from '@/modules/payment-problems';
import { getPorts } from '@/ports/registry';
import type { SessionStatus } from './constants';
import { settlementFor, type Settlement, type SettlementCause } from './policy';
import { loadSession, updateSession, type SessionRow } from './queries';

/** Every ledger entry about sessions is made here. The amounts come from `policy.ts`. */

export const referenceOf = (sessionId: number) => `session:${sessionId}`;
export const sessionIdOf = (reference: string) => Number(reference.split(':')[1]);

export async function postCharge(tx: Sql, session: SessionRow, now: Date): Promise<void> {
  await postTransaction(tx, {
    key: `${referenceOf(session.id)}:charge`,
    kind: 'charge',
    reference: referenceOf(session.id),
    occurredAt: now,
    entries: [
      { account: 'gateway', amountPaise: session.pricePaise },
      { account: 'unearned', amountPaise: -session.pricePaise },
    ],
  });
}

async function postSettlement(
  tx: Sql,
  session: SessionRow,
  { refundPaise, payoutPaise }: Settlement,
  now: Date,
): Promise<void> {
  await postTransaction(tx, {
    key: `${referenceOf(session.id)}:settle`,
    kind: 'settle',
    reference: referenceOf(session.id),
    occurredAt: now,
    entries: [
      { account: 'unearned', amountPaise: session.pricePaise },
      { account: 'refunds_due', amountPaise: -refundPaise },
      { account: 'revenue', amountPaise: refundPaise - session.pricePaise },
      { account: 'insider_cost', amountPaise: payoutPaise },
      { account: 'insider_payable', userId: session.insiderUserId, amountPaise: -payoutPaise },
    ],
  });
}

/** A payment for a hold that had already ended: all of it goes back. */
export async function returnLateCharge(tx: Sql, session: SessionRow, now: Date): Promise<void> {
  await postSettlement(tx, session, { refundPaise: session.pricePaise, payoutPaise: 0 }, now);
}

const OUTCOME: Record<
  SettlementCause,
  { status: SessionStatus; cancelledBy?: 'candidate' | 'insider' | 'rolish' }
> = {
  completed: { status: 'completed' },
  candidate_cancelled: { status: 'cancelled', cancelledBy: 'candidate' },
  insider_cancelled: { status: 'cancelled', cancelledBy: 'insider' },
  rolish_cancelled: { status: 'cancelled', cancelledBy: 'rolish' },
  candidate_no_show: { status: 'candidate_no_show' },
  insider_no_show: { status: 'insider_no_show' },
};

/** The only way out of "confirmed". The session must be locked by the caller. */
export async function settle(
  tx: Sql,
  session: SessionRow,
  cause: SettlementCause,
  now: Date,
): Promise<Settlement> {
  if (session.status !== 'confirmed') throw new Error('Only a confirmed session can be settled.');
  const settlement = settlementFor({
    cause,
    pricePaise: session.pricePaise,
    payoutPaise: session.payoutPaise,
    startsAt: session.startsAt,
    at: now,
    moveRequested: session.moveRequestedAt !== null,
  });
  await postSettlement(tx, session, settlement, now);
  const { status, cancelledBy } = OUTCOME[cause];
  await updateSession(tx, session.id, {
    status,
    settled_at: now,
    ...(cancelledBy ? { cancelled_by: cancelledBy } : {}),
  });
  return settlement;
}

/** What a settled session has refunded and paid out so far, corrections included. */
export async function settledTotals(tx: Sql, session: SessionRow): Promise<Settlement> {
  const reference = referenceOf(session.id);
  const revenue = await referenceBalance(tx, 'revenue', reference);
  const payable = await referenceBalance(tx, 'insider_payable', reference);
  return { refundPaise: session.pricePaise + revenue, payoutPaise: -payable || 0 };
}

/** Bring a settled session to new totals. The same totals again change nothing. */
export async function correct(
  tx: Sql,
  session: SessionRow,
  target: Settlement,
  now: Date,
): Promise<void> {
  const current = await settledTotals(tx, session);
  const refund = target.refundPaise - current.refundPaise;
  const payout = target.payoutPaise - current.payoutPaise;
  if (refund === 0 && payout === 0) return;
  const reference = referenceOf(session.id);
  await postTransaction(tx, {
    key: `${reference}:correct:${await transactionCount(tx, reference)}`,
    kind: 'correct',
    reference,
    occurredAt: now,
    entries: [
      { account: 'revenue', amountPaise: refund },
      { account: 'refunds_due', amountPaise: -refund },
      { account: 'insider_cost', amountPaise: payout },
      { account: 'insider_payable', userId: session.insiderUserId, amountPaise: -payout },
    ],
  });
}

/**
 * Hand decided refunds to the payment service and record each once it is taken. Safe to
 * repeat after a crash at any point: the service and the ledger both know the reference.
 */
export async function sendRefunds(now: Date): Promise<number> {
  let sent = 0;
  for (const refund of await listRefundsToSend('session')) {
    try {
      const session = await loadSession(sessionIdOf(refund.reference));
      if (!session?.chargeId) throw new Error('A refund has no charge to go back to.');
      await getPorts().payments.refund({
        chargeId: session.chargeId,
        amountMinor: refund.amountPaise,
        reference: `refund:${refund.transactionId}`,
      });
      await inSqlTransaction((tx) => postRefundSent(tx, refund, now));
      await settleProblem('refund_failed', refund.reference, 'by_itself', 'system', now);
      sent += 1;
    } catch (error) {
      getLogger().error('insiders.refund_not_sent', {
        transactionId: refund.transactionId,
        err: error,
      });
      await noteProblem('refund_failed', refund.reference, plainReason(error), now);
    }
  }
  return sent;
}
