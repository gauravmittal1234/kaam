import { inSqlTransaction, sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { paymentsMode } from '@/lib/payments-mode';
import {
  listRefundsSent,
  listRefundsToSend,
  postRefundSent,
  postTransaction,
} from '@/modules/ledger';
import {
  noteProblem,
  plainReason,
  settleProblem,
  type ProblemFixer,
} from '@/modules/payment-problems';
import { getPorts } from '@/ports/registry';
import { errors } from '@/lib/errors';
import { arePlansOn } from './allowance';
import { remindFounding } from './founding';
import { tellEnding } from './notices';
import {
  checkPass,
  DAY_MS,
  isOnSale,
  loadPass,
  lockPass,
  PASS_COLUMNS,
  referenceOf,
  type PassRow,
} from './passes';
import { REMIND_DAYS_BEFORE } from './plans';
import { tellWishes } from './wishes';

/**
 * The background run, each minute: find payments nobody told us about, remind, book what is
 * earned, and send refunds. It also runs while plans are off, so that money that has moved is
 * always seen through. Every step can be repeated, and one pass that fails stops no other.
 */

const HOUR = 60 * 60_000;
/** Razorpay can hear from a bank up to three days late. Later than this, it goes back whole. */
const OPEN_FOR_MS = 4 * DAY_MS;
const BATCH = 200;
/** Told that a pass was paid, and still no money in the records: now a person has to look. */
const HEARD_FOR_MS = 15 * 60_000;

async function each<T extends { id: number }>(
  items: T[],
  event: string,
  work: (item: T) => Promise<unknown>,
): Promise<number> {
  let done = 0;
  for (const item of items) {
    try {
      if ((await work(item)) !== false) done += 1;
    } catch (error) {
      getLogger().error(event, { passId: item.id, err: error });
    }
  }
  return done;
}

const isLive = () => paymentsMode() === 'live';

async function lookForPayments(now: Date): Promise<number> {
  if (!isOnSale()) return 0;
  // Often in the first hour, while somebody may be waiting for it, and then now and again.
  const { rows } = await sqlPool().query<{ id: number; startedAt: Date; heardAt: Date | null }>(
    `SELECT id, payment_started_at AS "startedAt", payment_heard_at AS "heardAt" FROM plan_passes
     WHERE status = 'started' AND is_live = $1
       AND (payment_started_at > $2 OR payment_looked_at IS NULL OR payment_looked_at < $3)
     ORDER BY id LIMIT $4`,
    [isLive(), new Date(now.getTime() - HOUR), new Date(now.getTime() - 6 * HOUR), BATCH],
  );
  return each(rows, 'plans.look_failed', async ({ id, startedAt, heardAt }) => {
    if ((await checkPass(id, { now })) !== 'none') return true;
    if (heardAt && now.getTime() - heardAt.getTime() > HEARD_FOR_MS) {
      const text = 'We were told that this was paid, and the records show no money.';
      await noteProblem('paid_no_pass', referenceOf(id), text, now);
    }
    const isOver = now.getTime() - startedAt.getTime() > OPEN_FOR_MS;
    await sqlPool().query(
      `UPDATE plan_passes SET payment_looked_at = $2, updated_at = now(),
         status = CASE WHEN $3 AND payment_started_at = $4 THEN 'closed' ELSE status END
       WHERE id = $1 AND status = 'started'`,
      [id, now, isOver, startedAt],
    );
    return false;
  });
}

/** Once for each pass, and not when another one follows it. */
async function remind(now: Date): Promise<number> {
  if (!arePlansOn(now)) return 0;
  const { rows } = await sqlPool().query<PassRow>(
    `UPDATE plan_passes p SET reminded_at = $1, updated_at = now()
     WHERE p.status = 'active' AND p.kind = 'bought' AND p.reminded_at IS NULL AND p.is_live = $3
       AND p.ends_at > $1 AND p.ends_at <= $2
       AND NOT EXISTS (SELECT 1 FROM plan_passes later WHERE later.status = 'active'
         AND (later.is_live = p.is_live OR later.kind = 'granted') AND later.ends_at > p.ends_at
         AND CASE WHEN p.company_id IS NULL
           THEN later.user_id = p.user_id AND later.company_id IS NULL
           ELSE later.company_id = p.company_id END)
     RETURNING ${PASS_COLUMNS}`,
    [now, new Date(now.getTime() + REMIND_DAYS_BEFORE * DAY_MS), isLive()],
  );
  return each(rows, 'plans.reminder_failed', tellEnding);
}

/** Its last day is over: the price is Rolish's now. */
async function earn(now: Date): Promise<number> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM plan_passes WHERE status = 'active' AND kind = 'bought' AND earned_at IS NULL AND ends_at <= $1
     ORDER BY id LIMIT $2`,
    [now, BATCH],
  );
  return each(rows, 'plans.earn_failed', ({ id }) =>
    inSqlTransaction(async (tx) => {
      const pass = await lockPass(tx, id);
      if (pass?.status !== 'active' || pass.earnedAt || !pass.endsAt || pass.endsAt > now) {
        return false;
      }
      await postTransaction(tx, {
        key: `${referenceOf(id)}:earned`,
        kind: 'settle',
        reference: referenceOf(id),
        occurredAt: now,
        entries: [
          { account: 'unearned', amountPaise: pass.pricePaise },
          { account: 'revenue', amountPaise: -pass.pricePaise },
        ],
      });
      await tx.query('UPDATE plan_passes SET earned_at = $2, updated_at = now() WHERE id = $1', [
        id,
        now,
      ]);
      return true;
    }),
  );
}

type Refund = Awaited<ReturnType<typeof listRefundsToSend>>[number];

/** Safe to repeat: the payment service knows the reference. False: it is not ours to send now. */
async function askForMoneyBack(refund: Refund): Promise<boolean> {
  const pass = await loadPass(Number(refund.reference.split(':')[1]));
  if (!pass?.chargeId) throw new Error('A refund has no charge to go back to.');
  // Test money cannot go back through the real service.
  if (!isOnSale() || pass.isLive !== isLive()) return false;
  await getPorts().payments.refund({
    chargeId: pass.chargeId,
    amountMinor: refund.amountPaise,
    reference: `refund:${refund.transactionId}`,
  });
  return true;
}

/** Safe to repeat after a crash at any point: the service and the ledger both know the reference. */
async function sendPassRefunds(now: Date): Promise<number> {
  if (!isOnSale()) return 0;
  const due = (await listRefundsToSend('pass')).map((refund) => ({
    ...refund,
    id: Number(refund.reference.split(':')[1]),
  }));
  return each(due, 'plans.refund_not_sent', async ({ id: _id, ...refund }) => {
    try {
      if (!(await askForMoneyBack(refund))) return false;
    } catch (error) {
      await noteProblem('refund_failed', refund.reference, plainReason(error), now);
      throw error;
    }
    await inSqlTransaction((tx) => postRefundSent(tx, refund, now));
    await settleProblem('refund_failed', refund.reference, 'by_itself', 'system', now);
    return true;
  });
}

/** For staff: try again, now, what went wrong with the payment or the refund of a pass. */
export const fixPassPayment: ProblemFixer = async ({ kind, reference }, now) => {
  const id = Number(reference.split(':')[1]);
  if (!isOnSale()) throw errors.conflict('Payments are switched off, so nothing can be tried now.');
  if (kind === 'paid_no_pass') {
    const found = await checkPass(id, { now }).catch((error: unknown) => {
      throw errors.conflict(plainReason(error));
    });
    if (found === 'none') throw errors.conflict('Looked again: the records still show no money.');
    return `The payment of P-${id} was found.`;
  }
  const waiting = (await listRefundsToSend('pass', 500)).filter(
    (one) => one.reference === reference,
  );
  const refunds = [...waiting, ...(await listRefundsSent(reference))];
  if (refunds.length === 0) throw errors.conflict('No refund is decided for this payment.');
  for (const refund of refunds) {
    const isAsked = await askForMoneyBack(refund).catch((error: unknown) => {
      throw errors.conflict(plainReason(error));
    });
    if (!isAsked) throw errors.conflict('This was paid in the other mode, test or real.');
    if (waiting.includes(refund)) {
      await inSqlTransaction((tx) => postRefundSent(tx, refund, now));
    }
  }
  return `The refund of P-${id} was asked for again.`;
};

export async function runPlansUpkeep({ now = new Date() }: { now?: Date } = {}) {
  return {
    found: await lookForPayments(now),
    reminded: await remind(now),
    foundingReminded: (await remindFounding(now)).length,
    earned: await earn(now),
    refundsSent: await sendPassRefunds(now),
    toldOnSale: await tellWishes(now),
  };
}
