import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { fromIndiaClock, indiaDate } from '@/lib/india-time';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { isPaidElsewhere, paymentsMode } from '@/lib/payments-mode';
import { postTransaction } from '@/modules/ledger';
import { settleProblem } from '@/modules/payment-problems';
import type { Charge, Checkout, NeedsBuyer } from '@/ports/payments';
import { getPorts } from '@/ports/registry';
import { arePlansOn, audienceOf, ownerKey, type Owner } from './allowance';
import { tellPaid, tellRefundAnswer, tellReturned } from './notices';
import { planOf, plansHome, workAt, type Extras } from './plans';

/**
 * Buying a pass, once and only once. Nothing is on until the payment service's own records show
 * the money: the buyer coming back, its notice and the background run all end in `checkPass`.
 *
 * A pass is a purchase that ends by itself. No code here can charge anybody a second time.
 */

export const CHECK_PASS_JOB = 'plans.check_pass';
export const DAY_MS = 24 * 60 * 60_000;
export const NOT_ON_SALE = 'Passes are not on sale yet.';
const PASS_NOT_FOUND = 'That pass was not found.';
/** New purchases one person or team can start in 24 hours. Pressing again is the same one. */
const PURCHASES_PER_DAY = 10;

export type PassStatus = 'started' | 'active' | 'returned' | 'refunded' | 'closed';

export interface PassRow {
  id: number;
  userId: number;
  companyId: number | null;
  /** granted: given by Rolish for nothing. It is never paid, refunded or earned. */
  kind: 'bought' | 'granted';
  plan: string;
  days: number;
  pricePaise: number;
  extras: Extras;
  isLive: boolean;
  status: PassStatus;
  paymentStartedAt: Date;
  chargeId: string | null;
  paidAt: Date | null;
  startsAt: Date | null;
  endsAt: Date | null;
  earnedAt: Date | null;
  refundAskedAt: Date | null;
  refundAnsweredAt: Date | null;
  refundPaise: number | null;
  /** The screen the buyer was working on. Read it through `workAt`. */
  backTo: string | null;
  lookedAt: Date | null;
}

export const PASS_COLUMNS = `id, user_id AS "userId", company_id AS "companyId", kind, plan, days,
  price_paise AS "pricePaise", extras, is_live AS "isLive", status,
  payment_started_at AS "paymentStartedAt", charge_id AS "chargeId", paid_at AS "paidAt",
  starts_at AS "startsAt", ends_at AS "endsAt", earned_at AS "earnedAt",
  refund_asked_at AS "refundAskedAt", refund_answered_at AS "refundAnsweredAt",
  refund_paise AS "refundPaise", back_to AS "backTo", payment_looked_at AS "lookedAt"`;

interface At {
  now?: Date;
}

export const referenceOf = (passId: number) => `pass:${passId}`;

const ownerOf = (pass: PassRow): Owner =>
  pass.companyId === null ? { userId: pass.userId } : { companyId: pass.companyId };

/** The rows of one owner: `$1` is `ownerId(owner)`. */
const mine = (owner: Owner) =>
  'userId' in owner ? 'user_id = $1 AND company_id IS NULL' : 'company_id = $1';
const ownerId = (owner: Owner) => ('userId' in owner ? owner.userId : owner.companyId);

/** A grant counts beside test passes and real ones alike: `$2` is whether payments are live. */
const COUNTS = `(kind = 'granted' OR is_live = $2)`;

const isLiveNow = () => paymentsMode() === 'live';

/** Can anyone buy? Not where no payment service is set up. */
export const isOnSale = (): boolean => paymentsMode() !== 'off';

export async function lockPass(tx: Sql, passId: number): Promise<PassRow | null> {
  return first(
    await tx.query<PassRow>(`SELECT ${PASS_COLUMNS} FROM plan_passes WHERE id = $1 FOR UPDATE`, [
      passId,
    ]),
  );
}

export async function loadPass(passId: number): Promise<PassRow | null> {
  return first(
    await sqlPool().query<PassRow>(`SELECT ${PASS_COLUMNS} FROM plan_passes WHERE id = $1`, [
      passId,
    ]),
  );
}

// --- buying ------------------------------------------------------------------------

const buySchema = z.object({
  plan: z.string().max(40),
  /** The price on the button that was pressed. */
  pricePaise: z.number().int().positive(),
  /** Where they were working, to bring them back to it. */
  back: z.string().max(80).nullish(),
});

export interface Buying {
  passId: number;
  /** Where to send the browser to pay. Null: it is paid already. */
  checkout: Checkout | null;
}

/**
 * Go to pay for a pass. Pressing twice, or coming back to it later, is the same purchase with the
 * same order at the payment service, so it cannot be paid twice.
 */
export async function buyPass(
  buyerId: number,
  owner: Owner,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<Buying> {
  const wanted = buySchema.safeParse(input);
  const plan = wanted.success ? planOf(wanted.data.plan) : undefined;
  if (!arePlansOn(now) || !wanted.success || plan?.audience !== audienceOf(owner)) {
    throw errors.notFound('That pass was not found.');
  }
  if (!isOnSale()) throw errors.conflict(NOT_ON_SALE);
  if (wanted.data.pricePaise !== plan.pricePaise) {
    throw errors.conflict('The price has changed since this page was opened. Look at it again.');
  }
  const companyId = 'companyId' in owner ? owner.companyId : null;
  const extras = JSON.stringify(plan.extras);
  const backTo = workAt(wanted.data.back)?.href ?? null;
  const passId = await inSqlTransaction(async (tx) => {
    await lockKey(tx, ownerKey(owner));
    const open = first(
      await tx.query<{ id: number }>(
        `UPDATE plan_passes SET payment_started_at = $1, back_to = $9, updated_at = now()
         WHERE id = (SELECT id FROM plan_passes
           WHERE status = 'started' AND user_id = $2 AND company_id IS NOT DISTINCT FROM $3
             AND plan = $4 AND price_paise = $5 AND days = $6 AND extras = $7::jsonb
             AND is_live = $8
           ORDER BY id DESC LIMIT 1)
         RETURNING id`,
        [
          now,
          buyerId,
          companyId,
          plan.key,
          plan.pricePaise,
          plan.days,
          extras,
          isLiveNow(),
          backTo,
        ],
      ),
    );
    if (open) return open.id;
    const { rowCount: today } = await tx.query(
      `SELECT 1 FROM plan_passes WHERE ${mine(owner)} AND kind = 'bought' AND payment_started_at > $2`,
      [ownerId(owner), new Date(now.getTime() - DAY_MS)],
    );
    if ((today ?? 0) >= PURCHASES_PER_DAY) {
      throw errors.rateLimited(
        `You have started ${PURCHASES_PER_DAY} purchases in 24 hours. Come back tomorrow, or write to us if something is wrong.`,
      );
    }
    const made = first(
      await tx.query<{ id: number }>(
        `INSERT INTO plan_passes
           (user_id, company_id, plan, price_paise, days, extras, is_live, payment_started_at, back_to)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) RETURNING id`,
        [
          buyerId,
          companyId,
          plan.key,
          plan.pricePaise,
          plan.days,
          extras,
          isLiveNow(),
          now,
          backTo,
        ],
      ),
    );
    return (made as { id: number }).id;
  });

  const { appUrl } = getConfig();
  let charge: Charge | NeedsBuyer;
  try {
    charge = await getPorts().payments.charge({
      userId: buyerId,
      amountMinor: plan.pricePaise,
      currency: 'INR',
      reference: referenceOf(passId),
      description: `${plan.name}. Paid once, does not renew`,
      returnUrl: `${appUrl}/api/payments/razorpay/pass/${passId}`,
      cancelUrl: `${appUrl}${passPath(passId, companyId)}?payment=cancelled`,
    });
  } catch (error) {
    getLogger().error('plans.charge_unconfirmed', { passId, err: error });
    // It may have been paid earlier, from another tab: then this finds it.
    await lookAtPassLater(passId);
    throw errors.conflict('The payment page did not open. Wait a minute, then try again.');
  }
  if (charge.status === 'needs_buyer') return { passId, checkout: charge.checkout };
  if (charge.status !== 'succeeded') {
    throw errors.conflict('The payment did not go through, so nothing was bought. Try again.');
  }
  await recordPassCharge(passId, charge, now);
  return { passId, checkout: null };
}

export const passPath = (passId: number, companyId: number | null) =>
  `${plansHome(companyId === null ? 'candidate' : 'hiring')}/passes/${passId}`;

export const lookAtPassLater = (passId: number) => enqueueUnique(CHECK_PASS_JOB, { passId });

/**
 * A signed message says that a pass was paid. That is no proof, so it only books a look; but when
 * the records never show the money, a person has to know (`upkeep.ts`).
 */
export async function heardOfPayment(passId: number, { now = new Date() }: At = {}) {
  await sqlPool().query(
    `UPDATE plan_passes SET payment_heard_at = coalesce(payment_heard_at, $2), updated_at = now()
     WHERE id = $1 AND charge_id IS NULL AND kind = 'bought'`,
    [passId, now],
  );
  await lookAtPassLater(passId);
}

/** Look for the payment of a pass and write down what is found. */
export async function checkPass(
  passId: number,
  { now = new Date() }: At = {},
): Promise<'active' | 'returned' | 'already' | 'none'> {
  const pass = await loadPass(passId);
  // A test purchase is not looked for with the real keys, nor the other way round.
  if (!pass || pass.kind !== 'bought' || !isOnSale() || pass.isLive !== isLiveNow()) return 'none';
  const charge = await getPorts().payments.findCharge(referenceOf(passId));
  return charge?.status === 'succeeded' ? recordPassCharge(passId, charge, now) : 'none';
}

/** The pass runs to the end of its last day in India, so nothing stops in the middle of one. */
export function endOf(days: number, now: Date, latestEnd: Date | null): Date {
  if (latestEnd && latestEnd > now) return new Date(latestEnd.getTime() + days * DAY_MS);
  const today = fromIndiaClock(`${indiaDate(now)}T00:00`) as Date;
  return new Date(today.getTime() + (days + 1) * DAY_MS);
}

/**
 * Write down a payment. The pass starts at once, and its days are added after those of a pass
 * that still runs. It all goes back when nobody waits for it any more: it came days too late, the
 * account is gone, or plans were switched off. Safe to call again with the same payment.
 */
export async function recordPassCharge(
  passId: number,
  charge: Charge,
  now: Date,
): Promise<'active' | 'returned' | 'already'> {
  const { outcome, pass } = await inSqlTransaction(async (tx) => {
    const seen = first(
      await tx.query<PassRow>(`SELECT ${PASS_COLUMNS} FROM plan_passes WHERE id = $1`, [passId]),
    );
    if (!seen) throw errors.notFound(PASS_NOT_FOUND);
    // The owner first, then the row: the order everything here takes them in.
    await lockKey(tx, ownerKey(ownerOf(seen)));
    const row = (await lockPass(tx, passId)) as PassRow;
    if (row.chargeId) return { outcome: 'already' as const, pass: row };
    const reference = referenceOf(passId);
    await postTransaction(tx, {
      key: `${reference}:charge`,
      kind: 'charge',
      reference,
      occurredAt: now,
      entries: [
        { account: 'gateway', amountPaise: row.pricePaise },
        { account: 'unearned', amountPaise: -row.pricePaise },
      ],
    });
    const { rowCount: isHere } = await tx.query(
      'SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL FOR SHARE',
      [row.userId],
    );
    if (row.status !== 'started' || !isHere || !arePlansOn(now)) {
      await postTransaction(tx, {
        key: `${reference}:returned`,
        kind: 'settle',
        reference,
        occurredAt: now,
        entries: [
          { account: 'unearned', amountPaise: row.pricePaise },
          { account: 'refunds_due', amountPaise: -row.pricePaise },
        ],
      });
      await tx.query(
        `UPDATE plan_passes SET status = 'returned', charge_id = $2, paid_at = $3,
           refund_paise = price_paise, updated_at = now() WHERE id = $1`,
        [passId, charge.chargeId, now],
      );
      return { outcome: 'returned' as const, pass: row };
    }
    const owner = ownerOf(row);
    const latest = first(
      await tx.query<{ endsAt: Date | null }>(
        `SELECT max(ends_at) AS "endsAt" FROM plan_passes
         WHERE ${mine(owner)} AND status = 'active' AND ${COUNTS}`,
        [ownerId(owner), row.isLive],
      ),
    );
    const endsAt = endOf(row.days, now, latest?.endsAt ?? null);
    await tx.query(
      `UPDATE plan_passes SET status = 'active', charge_id = $2, paid_at = $3, starts_at = $3,
         ends_at = $4, updated_at = now() WHERE id = $1`,
      [passId, charge.chargeId, now, endsAt],
    );
    return { outcome: 'active' as const, pass: { ...row, endsAt } };
  });
  if (outcome === 'active') {
    await recordAudit({
      actorUserId: pass.userId,
      action: 'plan_pass.bought',
      subjectType: 'plan_pass',
      subjectId: passId,
    });
    await tellPaid(pass);
  }
  if (outcome === 'returned') await tellReturned(pass);
  await settleProblem('paid_no_pass', referenceOf(passId), 'by_itself', 'system', now);
  return outcome;
}

// --- the buyer comes back -------------------------------------------------------------

/** What the page of a pass says after the buyer comes back. */
export const PASS_RESULTS = ['paid', 'returned', 'checking', 'failed', 'cancelled'] as const;
export type PassResult = (typeof PASS_RESULTS)[number];

/** Where the browser goes on to, once a signed return was checked against the records. */
export async function finishPassReturn(
  passId: number,
  fields: Record<string, string>,
): Promise<string> {
  const pass = await loadPass(passId);
  if (!pass) return '/';
  const to = (result: PassResult) => `${passPath(passId, pass.companyId)}?payment=${result}`;
  if (!isPaidElsewhere()) return to('failed');
  const reference = await getPorts().payments.readReturn(fields);
  if (reference !== referenceOf(passId)) return to('failed');
  try {
    const outcome = await checkPass(passId);
    if (outcome !== 'none') {
      const isReturned = (await loadPass(passId))?.status === 'returned';
      return to(isReturned ? 'returned' : 'paid');
    }
  } catch (error) {
    getLogger().error('plans.check_failed', { passId, err: error });
  }
  await heardOfPayment(passId);
  return to('checking');
}

// --- reading ---------------------------------------------------------------------------

/** One of the owner's own. To anybody else it does not exist. */
export async function getPass(owner: Owner, passId: number): Promise<PassRow | null> {
  const pass = await loadPass(passId);
  if (!pass) return null;
  const isTheirs =
    'userId' in owner
      ? pass.companyId === null && pass.userId === owner.userId
      : pass.companyId === owner.companyId;
  return isTheirs ? pass : null;
}

/** What they paid for or were given, newest first. One they turned back from is neither. */
export async function listPasses(owner: Owner): Promise<PassRow[]> {
  const { rows } = await sqlPool().query<PassRow>(
    `SELECT ${PASS_COLUMNS} FROM plan_passes
     WHERE ${mine(owner)} AND (charge_id IS NOT NULL OR kind = 'granted')
     ORDER BY id DESC LIMIT 50`,
    [ownerId(owner)],
  );
  return rows;
}

/**
 * The purchase they went to pay for in the last day and that nobody has seen paid yet: the page
 * was closed on the way back, or they turned back. Null once a later one was paid.
 */
export async function getOpenPurchase(
  owner: Owner,
  { now = new Date() }: At = {},
): Promise<PassRow | null> {
  if (!isPaidElsewhere()) return null;
  const last = first(
    await sqlPool().query<PassRow>(
      `SELECT ${PASS_COLUMNS} FROM plan_passes
       WHERE ${mine(owner)} AND kind = 'bought' AND is_live = $2 AND payment_started_at > $3
       ORDER BY payment_started_at DESC, id DESC LIMIT 1`,
      [ownerId(owner), isLiveNow(), new Date(now.getTime() - DAY_MS)],
    ),
  );
  return last?.status === 'started' ? last : null;
}

/** How many of each thing were taken from a pass. */
export async function usedOfPass(passId: number): Promise<Record<string, number>> {
  const { rows } = await sqlPool().query<{ feature: string; n: number }>(
    'SELECT feature, count(*)::int AS n FROM plan_uses WHERE pass_id = $1 GROUP BY feature',
    [passId],
  );
  return Object.fromEntries(rows.map((row) => [row.feature, row.n]));
}

// --- refunds -----------------------------------------------------------------------------

export async function askForRefund(
  owner: Owner,
  passId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  if (!(await getPass(owner, passId))) throw errors.notFound(PASS_NOT_FOUND);
  await inSqlTransaction(async (tx) => {
    const pass = await lockPass(tx, passId);
    if (pass?.status !== 'active' || pass.kind !== 'bought') {
      throw errors.conflict('This pass has no payment to give back.');
    }
    if (pass.refundAskedAt && !pass.refundAnsweredAt) return;
    if (pass.refundAnsweredAt) {
      throw errors.conflict(
        'You have an answer to this already. Reply to that email if it is not right.',
      );
    }
    await tx.query(
      'UPDATE plan_passes SET refund_asked_at = $2, updated_at = now() WHERE id = $1',
      [passId, now],
    );
  });
}

/** The whole days of a pass that nothing else covers yet, from `now` on. */
export async function daysLeft(tx: Sql, pass: PassRow, now: Date): Promise<number> {
  if (!pass.endsAt || pass.endsAt <= now) return 0;
  const owner = ownerOf(pass);
  const before = first(
    await tx.query<{ endsAt: Date | null }>(
      `SELECT max(ends_at) AS "endsAt" FROM plan_passes
       WHERE ${mine(owner)} AND status = 'active' AND ${COUNTS} AND id <> $3
         AND (ends_at, id) < ($4, $3)`,
      [ownerId(owner), pass.isLive, pass.id, pass.endsAt],
    ),
  )?.endsAt;
  const from = before && before > now ? before : now;
  return Math.min(pass.days, Math.floor((pass.endsAt.getTime() - from.getTime()) / DAY_MS));
}

/** The passes that were to run after this one start as many days earlier. */
export async function moveUpAfter(tx: Sql, pass: PassRow, days: number): Promise<void> {
  const owner = ownerOf(pass);
  await tx.query(
    `UPDATE plan_passes SET ends_at = ends_at - make_interval(hours => $4), updated_at = now()
     WHERE ${mine(owner)} AND status = 'active' AND ${COUNTS} AND (ends_at, id) > ($5, $3)`,
    [ownerId(owner), pass.isLive, pass.id, days * 24, pass.endsAt],
  );
}

/** For the days that are left, in whole rupees. */
export const sharePaise = (pass: Pick<PassRow, 'pricePaise' | 'days'>, left: number): number =>
  Math.floor((pass.pricePaise * left) / pass.days / 100) * 100;

export interface RefundChoices {
  daysLeft: number;
  wholePaise: number;
  sharePaise: number;
}

export async function refundChoices(
  pass: PassRow,
  { now = new Date() }: At = {},
): Promise<RefundChoices> {
  const left = await daysLeft(sqlPool(), pass, now);
  return { daysLeft: left, wholePaise: pass.pricePaise, sharePaise: sharePaise(pass, left) };
}

export type RefundAnswer = 'whole' | 'share' | 'none';

/**
 * Staff answer: all of it, the days that are left, or nothing. Money back ends the pass, and one
 * that was to run after it moves up. What was made with it stays. `expectPaise` is the amount
 * staff saw: another one is refused.
 */
export async function answerRefund(
  passId: number,
  answer: RefundAnswer,
  { expectPaise, now = new Date() }: { expectPaise: number; now?: Date },
): Promise<{ refundPaise: number }> {
  const { pass, refundPaise } = await inSqlTransaction(async (tx) => {
    const seen = first(
      await tx.query<PassRow>(`SELECT ${PASS_COLUMNS} FROM plan_passes WHERE id = $1`, [passId]),
    );
    if (!seen) throw errors.notFound(PASS_NOT_FOUND);
    const owner = ownerOf(seen);
    await lockKey(tx, ownerKey(owner));
    const row = (await lockPass(tx, passId)) as PassRow;
    if (row.status !== 'active' || row.kind !== 'bought') {
      throw errors.conflict('This pass is not one to refund.');
    }
    if (answer === 'none') {
      if (!row.refundAskedAt || row.refundAnsweredAt) {
        throw errors.conflict('Nobody is waiting for an answer about this pass.');
      }
      await tx.query(
        'UPDATE plan_passes SET refund_answered_at = $2, updated_at = now() WHERE id = $1',
        [passId, now],
      );
      return { pass: row, refundPaise: 0 };
    }
    const left = await daysLeft(tx, row, now);
    const amount = answer === 'whole' ? row.pricePaise : sharePaise(row, left);
    if (amount <= 0) throw errors.conflict('No days are left to give money back for.');
    if (amount !== expectPaise) {
      throw errors.conflict('The amount has changed since the page was opened. Look again.');
    }
    const reference = referenceOf(passId);
    await postTransaction(tx, {
      key: `${reference}:refund`,
      kind: 'settle',
      reference,
      occurredAt: now,
      entries: row.earnedAt
        ? [
            { account: 'revenue', amountPaise: amount },
            { account: 'refunds_due', amountPaise: -amount },
          ]
        : [
            { account: 'unearned', amountPaise: row.pricePaise },
            { account: 'refunds_due', amountPaise: -amount },
            { account: 'revenue', amountPaise: amount - row.pricePaise },
          ],
    });
    await moveUpAfter(tx, row, left);
    await tx.query(
      `UPDATE plan_passes SET status = 'refunded', refund_paise = $2, refund_answered_at = $3,
         earned_at = coalesce(earned_at, $3), ends_at = least(ends_at, $3), updated_at = now()
       WHERE id = $1`,
      [passId, amount, now],
    );
    return { pass: row, refundPaise: amount };
  });
  await tellRefundAnswer(pass, refundPaise);
  return { refundPaise };
}

// --- for staff only: these check nobody ------------------------------------------------------

export async function listPassesForStaff({ limit = 100 } = {}): Promise<PassRow[]> {
  const { rows } = await sqlPool().query<PassRow>(
    `SELECT ${PASS_COLUMNS} FROM plan_passes WHERE charge_id IS NOT NULL
     ORDER BY (status = 'active' AND refund_asked_at IS NOT NULL
               AND refund_answered_at IS NULL) DESC, id DESC LIMIT $1`,
    [limit],
  );
  return rows;
}

export const isWaitingForRefund = (pass: PassRow): boolean =>
  pass.status === 'active' && pass.refundAskedAt !== null && pass.refundAnsweredAt === null;
