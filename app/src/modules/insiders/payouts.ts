import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { openToken, sealToken } from '@/lib/crypto/token-box';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { paymentsMode } from '@/lib/payments-mode';
import { postTransaction } from '@/modules/ledger';
import { noteProblem, settleProblem, type PaymentProblem } from '@/modules/payment-problems';
import type { Payout, PayoutDestination } from '@/ports/payouts';
import { getPorts } from '@/ports/registry';
import { assertCandidate } from './access';
import { DETAILS_WAIT_HOURS, formatPaise, PAYOUT_DAY } from './constants';
import { parseInput } from './input';
import { tellPayouts } from './notices';
import {
  claimDetailsNotice,
  deleteDetails,
  finishPayout,
  insertPayout,
  loadDetails,
  loadOwed,
  loadOwedPeople,
  loadPayout,
  loadPayoutsOf,
  loadSendingIds,
  loadStanding,
  lockPayout,
  saveDetailsRow,
  type PayoutDetailsRow,
  type PayoutRow,
} from './payout-queries';
import { lastPayday } from './schedule';

/**
 * Paying insiders. Each Monday everything settled before it goes out in one payout. The ledger
 * moves in the same transaction as the payout is written, so nothing can be sent twice: asked
 * again, the payout service is given the same reference.
 *
 * Real money needs a real service and PAYOUTS_LIVE=yes. Neither is there today.
 */

interface At {
  now?: Date;
}
const HOUR = 60 * 60_000;

export type PayoutsMode = 'off' | 'stand_in' | 'live';

export function payoutsMode(): PayoutsMode {
  const { adapters, arePayoutsLive } = getConfig();
  if (adapters.payouts === 'off') return 'off';
  const isLive = paymentsMode() === 'live';
  // A stand-in must never "pay" what real sessions earned, nor a real service a test balance.
  if (getPorts().payouts.isReal) return isLive && arePayoutsLive ? 'live' : 'off';
  return isLive ? 'off' : 'stand_in';
}
/** Which sessions and payouts count: the real ones once payments are, and the tests until then. */
export const countsLive = (): boolean => paymentsMode() === 'live';

export const payoutReference = (id: number) => `payout:${id}`;
const lockPayouts = (userId: number) => `insider-payouts:${userId}`;

// --- where to send it ------------------------------------------------------------

const holder = z
  .string('Enter the name on the account.')
  .trim()
  .min(2, 'Enter the name on the account.')
  .max(100, 'Keep the name under 100 characters.')
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\d .,&'’()-]*$/u, 'Enter the name as the bank has it.');
const detailsSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({
      kind: z.literal('upi'),
      name: holder,
      address: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/, 'Enter a UPI ID, like name@bank.'),
    }),
    z
      .object({
        kind: z.literal('bank'),
        name: holder,
        account: z
          .string()
          .transform((text) => text.replace(/\s/g, ''))
          .pipe(z.string().regex(/^\d{9,18}$/, 'An account number has 9 to 18 digits.')),
        accountAgain: z.string().transform((text) => text.replace(/\s/g, '')),
        ifsc: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'An IFSC has 11 characters, like ABCD0123456.'),
      })
      .refine(
        (one) => one.account === one.accountAgain,
        'The two account numbers are not the same.',
      ),
  ],
  'Choose UPI or a bank account.',
);

/** The last characters: enough to know one's own account, and no use to anybody else. */
export function shownOf(destination: PayoutDestination): string {
  if (destination.kind === 'bank') return `••••${destination.account.slice(-4)}`;
  const [name = '', bank = ''] = destination.address.split('@');
  return `••••${name.length > 4 ? name.slice(-2) : ''}@${bank}`.slice(0, 40);
}

const boundTo = (userId: number) => ({ purpose: 'insider.payout', userId });
const seal = (userId: number, destination: PayoutDestination) =>
  sealToken(getConfig().tokenKeys, JSON.stringify(destination), boundTo(userId));
function open(userId: number, sealed: string): PayoutDestination | null {
  const text = openToken(getConfig().tokenKeys, sealed, boundTo(userId));
  return text === null ? null : (JSON.parse(text) as PayoutDestination);
}

export async function savePayoutDetails(
  userId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  const typed = parseInput(detailsSchema, input);
  if (getConfig().tokenKeys.length === 0) {
    throw errors.conflict('Payout details cannot be kept safely here yet, so nothing was saved.');
  }
  const destination: PayoutDestination =
    typed.kind === 'upi'
      ? typed
      : { kind: 'bank', name: typed.name, account: typed.account, ifsc: typed.ifsc };
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, lockPayouts(userId));
    await saveDetailsRow(tx, {
      userId,
      kind: destination.kind,
      sealed: seal(userId, destination),
      shown: shownOf(destination),
      now,
    });
  });
  await recordAudit({
    actorUserId: userId,
    action: 'insider.payout_details_saved',
    detail: { kind: destination.kind },
  });
  await tellPayouts(userId, {
    subject: 'Your payout details were changed',
    text: `Payouts go to the new details from ${DETAILS_WAIT_HOURS} hours after the change. If this was not you, remove the details on the page below, then write to us.`,
  });
}

export async function removePayoutDetails(userId: number): Promise<void> {
  await assertCandidate(userId);
  const isGone = await inSqlTransaction(async (tx) => {
    await lockKey(tx, lockPayouts(userId));
    return deleteDetails(tx, userId);
  });
  if (isGone) await recordAudit({ actorUserId: userId, action: 'insider.payout_details_removed' });
}

// --- who can be paid -------------------------------------------------------------

/** What stands between an insider and their money. "ready": nothing does. */
export type PayoutBlock =
  'suspended' | 'no_details' | 'new_details' | 'failed' | 'sending' | 'ready';

export function blockOf(
  now: Date,
  {
    isSuspended,
    details,
    latest,
  }: {
    isSuspended: boolean;
    details: Pick<PayoutDetailsRow, 'changedAt'> | null;
    latest: Pick<PayoutRow, 'status' | 'failedAt'> | null;
  },
): PayoutBlock {
  if (latest?.status === 'sending') return 'sending';
  if (isSuspended) return 'suspended';
  if (!details) return 'no_details';
  if (now.getTime() < details.changedAt.getTime() + DETAILS_WAIT_HOURS * HOUR) return 'new_details';
  const hasFailed = latest?.status === 'failed' && latest.failedAt !== null;
  return hasFailed && details.changedAt <= (latest.failedAt as Date) ? 'failed' : 'ready';
}

/**
 * Write one payout of what is due, and take it off the balance. Null when nothing is due or
 * something is in the way. `past` lets a person at Rolish go past that and past the calendar.
 */
async function preparePayout(
  userId: number,
  now: Date,
  { until, past = [] }: { until: Date; past?: PayoutBlock[] },
): Promise<{ id: number } | { block: PayoutBlock | 'nothing_due' }> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, lockPayouts(userId));
    const isLive = countsLive();
    const owed = await loadOwed(tx, userId, { isLive, until });
    const amountPaise = Math.min(owed.nowPaise, owed.duePaise);
    if (amountPaise <= 0) return { block: 'nothing_due' as const };
    const details = await loadDetails(userId, tx);
    const block = blockOf(now, {
      ...(await loadStanding(tx, userId)),
      details,
      latest: (await loadPayoutsOf(userId, isLive, 1, tx))[0] ?? null,
    });
    if (!details || (block !== 'ready' && !past.includes(block))) return { block };
    const id = await insertPayout(tx, {
      userId,
      amountPaise,
      kind: details.kind,
      sealed: details.sealed,
      shown: details.shown,
      isLive,
      now,
    });
    await postTransaction(tx, {
      key: `${payoutReference(id)}:out`,
      kind: 'payout',
      reference: payoutReference(id),
      occurredAt: now,
      entries: [
        { account: 'insider_payable', userId, amountPaise },
        { account: 'payouts_due', amountPaise: -amountPaise },
      ],
    });
    return { id };
  });
}

// --- sending ---------------------------------------------------------------------

/**
 * Write down what the bank said. "failed" may come after "arrived", when a bank sends money back:
 * it is owed again. The same answer twice changes nothing.
 */
export async function recordPayoutAnswer(
  id: number,
  answer: Pick<Payout, 'payoutId' | 'status'>,
  now: Date,
): Promise<PayoutRow['status']> {
  const { row, status, isNew } = await inSqlTransaction(async (tx) => {
    const payout = await lockPayout(tx, id);
    if (!payout) throw new Error('That payout does not exist.');
    const { userId, amountPaise } = payout;
    const wasSending = payout.status === 'sending';
    const same = { row: payout, status: payout.status, isNew: false };
    if (answer.status === 'on_its_way') return same;
    if (answer.status === 'arrived' && !wasSending) return same;
    if (answer.status === 'failed' && !wasSending && payout.status !== 'sent') return same;
    const next = answer.status === 'arrived' ? ('sent' as const) : ('failed' as const);
    await postTransaction(tx, {
      key: `${payoutReference(id)}:${next === 'sent' ? 'sent' : 'back'}`,
      kind: next === 'sent' ? 'payout_sent' : 'payout_back',
      reference: payoutReference(id),
      occurredAt: now,
      entries: [
        { account: wasSending ? 'payouts_due' : 'gateway', amountPaise },
        next === 'sent'
          ? { account: 'gateway', amountPaise: -amountPaise }
          : { account: 'insider_payable', userId, amountPaise: -amountPaise },
      ],
    });
    await finishPayout(tx, id, { status: next, payoutId: answer.payoutId, now });
    return { row: payout, status: next, isNew: true };
  });
  if (!isNew) return status;
  const amount = formatPaise(row.amountPaise);
  if (status === 'sent') {
    await settleEarlier(row.userId, now);
    await tellPayouts(row.userId, {
      subject: row.isLive ? `${amount} was sent to you` : `A test payout of ${amount} was made`,
      text: row.isLive
        ? 'Your payout was sent. How it adds up is on your earnings page.'
        : 'Payments are being tested, so no money moved. How it adds up is on your earnings page.',
    });
  } else {
    await noteProblem(
      'payout_failed',
      payoutReference(id),
      'The bank did not take it. The insider was asked to check their details.',
      now,
    );
    await tellPayouts(row.userId, {
      subject: 'Your payout did not arrive',
      text: `Your bank did not take ${amount}. It is back in your balance. Check your payout details, and it goes out again a day after you change them.`,
    });
  }
  return status;
}

/** A payout that went makes the failed ones before it history: that money is in this one. */
async function settleEarlier(userId: number, now: Date): Promise<void> {
  for (const one of await loadPayoutsOf(userId, countsLive(), 20)) {
    if (one.status !== 'sending') {
      await settleProblem('payout_failed', payoutReference(one.id), 'by_itself', 'system', now);
    }
  }
}

/** Ask the payout service, or ask again. Throws when it could not be reached. */
async function sendPayout(id: number, now: Date): Promise<PayoutRow['status']> {
  const payout = await loadPayout(id);
  if (payout?.status !== 'sending') return payout?.status ?? 'failed';
  const mode = payoutsMode();
  if (mode === 'off' || payout.isLive !== (mode === 'live')) {
    throw errors.conflict('Payouts are switched off, so nothing was sent.');
  }
  const port = getPorts().payouts;
  const reference = payoutReference(id);
  const destination = payout.sealed ? open(payout.userId, payout.sealed) : null;
  const answer = destination
    ? await port.send({ reference, amountMinor: payout.amountPaise, destination })
    : // Sealed with a key that is gone. Unless it got there before, it goes back to the balance.
      ((await port.find(reference)) ?? { payoutId: '', status: 'failed' as const });
  return recordPayoutAnswer(id, answer, now);
}

/** One that cannot be sent is noted for a person, and tried again on the next run. */
async function trySend(id: number, now: Date): Promise<boolean> {
  try {
    return (await sendPayout(id, now)) === 'sent';
  } catch (error) {
    // The kind of fault alone: a service's words may repeat the account.
    getLogger().error('insiders.payout_not_sent', {
      payoutId: id,
      reason: error instanceof Error ? error.name : 'unknown',
    });
    await noteProblem(
      'payout_failed',
      payoutReference(id),
      'The payout service did not take it. It is tried again by itself.',
      now,
    );
    return false;
  }
}

/** Part of the upkeep. After ten on a Monday it pays everyone who can be paid. */
export async function runPayouts(now: Date): Promise<number> {
  if (payoutsMode() === 'off') return 0;
  const payday = lastPayday(now);
  for (const userId of await loadOwedPeople(countsLive())) {
    try {
      const made = await preparePayout(userId, now, { until: payday });
      if ('block' in made && made.block === 'no_details') await askForDetails(userId, payday, now);
    } catch (error) {
      getLogger().error('insiders.payout_not_made', { userId, err: error });
    }
  }
  let sent = 0;
  for (const id of await loadSendingIds(200)) if (await trySend(id, now)) sent += 1;
  return sent;
}

async function askForDetails(userId: number, payday: Date, now: Date): Promise<void> {
  if (!(await claimDetailsNotice(userId, payday, now))) return;
  await tellPayouts(userId, {
    subject: 'Tell us where to send your payout',
    text: `You have money waiting from your sessions, and we do not know where to send it. Add a UPI ID or a bank account, and it goes out a day later. After that, payouts go out every ${PAYOUT_DAY}.`,
  });
}

/**
 * The account is closing: everything settled goes out now, to details that have stood a day. They
 * are erased straight after. What cannot go stays owed: `listOwed` keeps showing it to staff.
 */
export async function payLastTime(userId: number, now: Date): Promise<void> {
  if (payoutsMode() === 'off') return;
  const made = await preparePayout(userId, now, { until: now });
  if ('id' in made) await trySend(made.id, now);
}

// --- for staff -------------------------------------------------------------------

const REFUSED: Record<PayoutBlock | 'nothing_due', string> = {
  nothing_due: 'Nothing is owed to this insider.',
  no_details: 'This insider has not said where to send it.',
  new_details: 'The details are new. Wait a day after a change before you pay.',
  sending: 'A payout to this insider is already under way.',
  suspended: 'This insider is suspended.',
  failed: 'The last payout failed and the details are the same.',
  ready: 'Nothing was sent.',
};
const SENT: Record<PayoutRow['status'], string> = {
  sent: 'It was sent.',
  sent_by_hand: 'It was sent by hand before.',
  sending: 'It is on its way. The bank has not answered yet.',
  failed: 'The bank did not take it. The money is back in the balance.',
};

/**
 * Pay one insider now, without waiting for Monday: also a suspended one, once staff have looked,
 * and again to details that failed. Never to details that are less than a day old.
 */
export async function payInsiderNow(
  userId: number,
  { by, now = new Date() }: { by: string } & At,
): Promise<string> {
  if (payoutsMode() === 'off') throw errors.conflict('Payouts are switched off.');
  const made = await preparePayout(userId, now, { until: now, past: ['suspended', 'failed'] });
  if ('block' in made) throw errors.conflict(REFUSED[made.block]);
  await recordAudit({
    action: 'insider_payout.sent_by_staff',
    subjectType: 'insider_payout',
    subjectId: made.id,
    detail: { by },
  });
  await trySend(made.id, now);
  return SENT[(await loadPayout(made.id))?.status ?? 'sending'];
}

/** "Send it again" on the list of payments that need a person. */
export async function fixPayout(problem: PaymentProblem, now: Date): Promise<string> {
  const payout = await loadPayout(Number(problem.reference.split(':')[1]));
  if (!payout) throw errors.notFound('That payout was not found.');
  if (payout.status === 'failed') return payInsiderNow(payout.userId, { by: 'staff', now });
  const status = await sendPayout(payout.id, now);
  if (status === 'sending' || status === 'failed') throw errors.conflict(SENT[status]);
  return SENT[status];
}

/** A person at Rolish sent the money themselves, so it must not go a second time. */
export async function markPayoutSentByHand(tx: Sql, reference: string, now: Date): Promise<void> {
  const id = Number(reference.split(':')[1]);
  const found = await loadPayout(id, tx);
  if (!found) throw errors.notFound('That payout was not found.');
  await lockKey(tx, lockPayouts(found.userId));
  const payout = await lockPayout(tx, id);
  if (!payout || payout.status === 'sent' || payout.status === 'sent_by_hand') return;
  const { userId, amountPaise, isLive } = payout;
  const wasSending = payout.status === 'sending';
  if (!wasSending) {
    const { nowPaise } = await loadOwed(tx, userId, { isLive, until: now });
    if (nowPaise < amountPaise) {
      throw errors.conflict('Less than this is owed now: it went out in a later payout.');
    }
  }
  await postTransaction(tx, {
    key: `${payoutReference(id)}:by_hand`,
    kind: 'payout_sent',
    reference: payoutReference(id),
    occurredAt: now,
    entries: [
      wasSending
        ? { account: 'payouts_due', amountPaise }
        : { account: 'insider_payable', userId, amountPaise },
      { account: 'gateway', amountPaise: -amountPaise },
    ],
  });
  await finishPayout(tx, id, { status: 'sent_by_hand', payoutId: null, now });
}
