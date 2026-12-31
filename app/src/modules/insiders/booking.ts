import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { isPaidElsewhere, paymentsMode, type PaymentsMode } from '@/lib/payments-mode';
import type { Charge, Checkout, NeedsBuyer } from '@/ports/payments';
import { getPorts } from '@/ports/registry';
import {
  assertCandidate,
  checkedSince,
  findVisibleInsider,
  INSIDER_NOT_FOUND,
  SESSION_NOT_FOUND,
} from './access';
import {
  BOOKING_OFF,
  HOLD_MINUTES,
  HOLDS_PER_DAY,
  kindFor,
  payoutFor,
  NOTE_MAX,
  SESSION_KINDS,
} from './constants';
import { parseInput } from './input';
import { postCharge, referenceOf, returnLateCharge } from './money';
import { tell } from './notices';
import {
  countHoldsSince,
  expireSession,
  expireOwnHolds,
  expireRunOutHolds,
  insertHold,
  loadBusy,
  loadHours,
  lockActiveProfile,
  lockOpenAccount,
  lockSession,
  updateSession,
  type SessionRow,
  pricesOf,
} from './queries';
import { formatWhen, indiaDateOf, slotStarts } from './schedule';

/**
 * Booking: keep the slot for ten minutes, take the payment, confirm. No two live sessions
 * can overlap for one person: requests about the same people take turns here, and the
 * database refuses an overlap whatever happens here (`insider_sessions_*_free`).
 */

interface At {
  now?: Date;
}

export const SLOT_GONE = 'That time has just been taken or is no longer open. Pick another one.';
export const OWN_OVERLAP = 'You already have a session at that time. Pick another one.';
const INSIDER_GONE =
  'This insider is no longer taking sessions, so this one was not booked. If a payment went through, all of it goes back to you.';
const HOLD_OVER = 'The time to pay ran out, so the slot was let go. Pick a time again.';

/**
 * How a session can be booked. On the live site only with real money: a real person must not hold
 * the time of a real insider with a pretend payment. Elsewhere the stand-ins are there to be tried.
 */
export const bookingModeOf = (mode: PaymentsMode, isProduction: boolean): PaymentsMode =>
  isProduction && mode !== 'live' ? 'off' : mode;
export const bookingMode = (): PaymentsMode =>
  bookingModeOf(paymentsMode(), getConfig().isProduction);

/** Can anyone book? While not, no time is held and nothing is paid for. */
export const isBookingOn = (): boolean => bookingMode() !== 'off';

/** Is there a payment service to ask about what was paid before? */
export const arePaymentsOn = (): boolean => paymentsMode() !== 'off';

export { isPaidElsewhere, paymentsMode };

const assertBookingOn = () => {
  if (!isBookingOn()) throw errors.conflict(BOOKING_OFF);
};

/** Which rule of the database an overlap broke, in words. Anything else is passed on. */
export function overlapError(error: unknown): unknown {
  const { code, constraint } = (error ?? {}) as { code?: string; constraint?: string };
  if (code !== '23P01') return error;
  return errors.conflict(
    constraint === 'insider_sessions_candidate_free' ? OWN_OVERLAP : SLOT_GONE,
  );
}

/** Always in the same order, so two requests about the same people never wait on each other. */
export async function lockPeople(tx: Sql, userIds: number[]): Promise<void> {
  for (const id of [...userIds].sort((a, b) => a - b)) await lockKey(tx, `insider-person:${id}`);
}

/** Refuse unless this start is one of the insider's open slots and both people are free. */
export async function assertSlotFree(
  tx: Sql,
  slot: {
    insiderProfileId: number;
    insiderUserId: number;
    candidateUserId: number;
    minutes: number;
    startsAt: Date;
    exceptSessionId?: number;
  },
  now: Date,
): Promise<void> {
  const end = slot.startsAt.getTime() + slot.minutes * 60_000;
  const busy = await loadBusy([slot.insiderUserId, slot.candidateUserId], now, {
    tx,
    ...(slot.exceptSessionId ? { exceptSessionId: slot.exceptSessionId } : {}),
  });
  const isOwn = busy.some(
    (entry) =>
      entry.userId === slot.candidateUserId &&
      entry.startsAt.getTime() < end &&
      slot.startsAt < entry.endsAt,
  );
  if (isOwn) throw errors.conflict(OWN_OVERLAP);
  const hours = (await loadHours([slot.insiderProfileId], indiaDateOf(now), tx)).get(
    slot.insiderProfileId,
  );
  const open = slotStarts({
    weekly: hours?.weekly ?? [],
    changes: hours?.changes ?? [],
    minutes: slot.minutes,
    now,
    busy,
  });
  if (!open.some((start) => start.getTime() === slot.startsAt.getTime())) {
    throw errors.conflict(SLOT_GONE);
  }
}

export const slotTime = z.iso
  .datetime({ offset: true, message: 'Pick a time.' })
  .transform((text) => new Date(text));

const holdSchema = z.object({
  insiderId: z.number().int().positive(),
  minutes: z
    .number()
    .refine((value) => SESSION_KINDS.some((kind) => kind.minutes === value), 'Pick a length.'),
  startsAt: slotTime,
  note: z.string().trim().max(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters.`).default(''),
});

/** Keep a slot for this candidate while they pay. An earlier unpaid one of theirs is let go. */
export async function holdSlot(
  userId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<{ sessionId: number; holdExpiresAt: Date }> {
  const viewer = await assertCandidate(userId);
  assertBookingOn();
  const wanted = parseInput(holdSchema, input);
  const insider = await findVisibleInsider(viewer, wanted.insiderId, now);
  if (!insider?.companyId) throw errors.notFound(INSIDER_NOT_FOUND);
  const kind = kindFor(wanted.minutes);
  const pricePaise = pricesOf(insider)[wanted.minutes];
  if (!kind || !pricePaise) {
    throw errors.conflict('This insider does not offer that length. Pick another one.');
  }
  const companyId = insider.companyId;
  const holdExpiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);
  try {
    const sessionId = await inSqlTransaction(async (tx) => {
      await lockPeople(tx, [insider.userId, userId]);
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60_000);
      if ((await countHoldsSince(tx, userId, dayAgo)) >= HOLDS_PER_DAY) {
        throw errors.rateLimited('You have started many bookings today. Try again tomorrow.');
      }
      await expireOwnHolds(tx, userId);
      await expireRunOutHolds(tx, [insider.userId, userId], now);
      // They may have stopped, paused or been suspended since the look above.
      if (!(await lockActiveProfile(tx, insider.id, checkedSince(now)))) {
        throw errors.notFound(INSIDER_NOT_FOUND);
      }
      const slot = {
        insiderProfileId: insider.id,
        insiderUserId: insider.userId,
        candidateUserId: userId,
        minutes: kind.minutes,
        startsAt: wanted.startsAt,
      };
      await assertSlotFree(tx, slot, now);
      return insertHold(tx, {
        ...slot,
        companyId,
        pricePaise,
        payoutPaise: payoutFor(pricePaise),
        isLive: paymentsMode() === 'live',
        note: wanted.note,
        holdExpiresAt,
        now,
      });
    });
    return { sessionId, holdExpiresAt };
  } catch (error) {
    throw overlapError(error);
  }
}

/** The caller's own booking as the candidate, locked. To anyone else it does not exist. */
async function lockOwnBooking(tx: Sql, userId: number, sessionId: number): Promise<SessionRow> {
  const session = await lockSession(tx, sessionId);
  if (session?.candidateUserId !== userId) throw errors.notFound(SESSION_NOT_FOUND);
  return session;
}

/**
 * Look for the payment of a session and write down what is found. The candidate coming back from
 * the payment page, the service's own notice and the background run all end up here.
 */
export async function checkPayment(
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<'confirmed' | 'returned' | 'already' | 'none'> {
  if (!arePaymentsOn()) return 'none';
  const charge = await getPorts().payments.findCharge(referenceOf(sessionId));
  return charge?.status === 'succeeded' ? recordCharge(sessionId, charge, now) : 'none';
}

/** Give up a slot before paying. */
export async function releaseHold(
  userId: number,
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  const own = await inSqlTransaction((tx) => lockOwnBooking(tx, userId, sessionId));
  if (own.status === 'held' && own.paymentStartedAt && isPaidElsewhere()) {
    // They may have paid in another tab a moment ago.
    if ((await checkPayment(sessionId, { now })) === 'confirmed') {
      throw errors.conflict('Your payment arrived, so this session is booked. You can cancel it.');
    }
  }
  await inSqlTransaction(async (tx) => {
    const session = await lockOwnBooking(tx, userId, sessionId);
    if (session.status !== 'held') throw errors.conflict('This booking is no longer waiting.');
    // Where the payment page is somewhere else, starting to pay is not paying. A payment that
    // still arrives finds the hold ended, and goes back whole (`recordCharge`).
    if (session.paymentStartedAt && !isPaidElsewhere()) {
      throw errors.conflict('We are checking a payment for this booking. Wait a few minutes.');
    }
    await expireSession(tx, sessionId);
  });
}

/**
 * Write down what became of a payment. A hold that still stands is confirmed; for one that
 * ended, whose insider stopped or was suspended, or whose candidate deleted their account, the
 * whole payment goes back. Safe to call again with the same payment.
 */
export async function recordCharge(
  sessionId: number,
  charge: Charge,
  now: Date,
): Promise<'confirmed' | 'returned' | 'already'> {
  const { outcome, session } = await inSqlTransaction(async (tx) => {
    const row = await lockSession(tx, sessionId);
    if (!row) throw errors.notFound(SESSION_NOT_FOUND);
    if (row.chargeId) return { outcome: 'already' as const, session: row };
    await postCharge(tx, row, now);
    const isActive = await lockActiveProfile(tx, row.insiderProfileId);
    const isStillHere = await lockOpenAccount(tx, row.candidateUserId);
    if (row.status === 'held' && isActive && isStillHere) {
      await updateSession(tx, sessionId, {
        status: 'confirmed',
        charge_id: charge.chargeId,
        paid_at: now,
      });
      return { outcome: 'confirmed' as const, session: row };
    }
    await expireSession(tx, sessionId);
    await updateSession(tx, sessionId, { charge_id: charge.chargeId });
    await returnLateCharge(tx, row, now);
    return { outcome: 'returned' as const, session: row };
  });
  if (outcome === 'confirmed') {
    await recordAudit({
      actorUserId: session.candidateUserId,
      action: 'insider_session.booked',
      subjectType: 'insider_session',
      subjectId: sessionId,
    });
    const when = formatWhen(session.startsAt);
    await tell(session.candidateUserId, {
      sessionId,
      subject: `Your session is booked: ${when}`,
      text: `Your ${session.minutes}-minute session is booked for ${when}. The meeting link appears on the session page an hour before the start.${paymentsMode() === 'live' ? '' : '\n\nPayments are not live: this is a test and nobody was charged.'}`,
    });
    await tell(session.insiderUserId, {
      sessionId,
      subject: `You have a new session: ${when}`,
      text: `Someone booked a ${session.minutes}-minute session with you for ${when}. Add a meeting link on the session page before then.`,
    });
  }
  if (outcome === 'returned' && isPaidElsewhere()) {
    await tell(session.candidateUserId, {
      sessionId,
      subject: 'Your payment came too late, and goes back',
      text: `Your payment for the session on ${formatWhen(session.startsAt)} arrived after the time was let go, so nothing was booked. All of it goes back to you. Banks usually take 5 to 7 working days.`,
    });
  }
  return outcome;
}

/**
 * Pay for a held slot. Pressing twice pays once. With a payment page elsewhere this answers with
 * where to send the browser, and `checkPayment` writes down how it went.
 */
export async function payForSession(
  userId: number,
  sessionId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<Checkout | null> {
  await assertCandidate(userId);
  const { agreed } = parseInput(z.object({ agreed: z.boolean() }), input);
  const session = await inSqlTransaction(async (tx) => {
    const row = await lockOwnBooking(tx, userId, sessionId);
    if (row.status === 'confirmed') return row;
    assertBookingOn();
    if (!agreed) {
      throw errors.validation('Tick the box to say you understand what you are buying.');
    }
    const isOver = row.holdExpiresAt <= now && (!row.paymentStartedAt || isPaidElsewhere());
    if (row.status !== 'held' || isOver) throw errors.conflict(HOLD_OVER);
    if (!(await lockActiveProfile(tx, row.insiderProfileId))) throw errors.conflict(INSIDER_GONE);
    await updateSession(tx, sessionId, { payment_started_at: now, candidate_agreed_at: now });
    return row;
  });
  if (session.status === 'confirmed') return null;

  const { appUrl } = getConfig();
  let charge: Charge | NeedsBuyer;
  try {
    charge = await getPorts().payments.charge({
      userId,
      amountMinor: session.pricePaise,
      currency: 'INR',
      reference: referenceOf(sessionId),
      description: `A ${session.minutes}-minute session on ${formatWhen(session.startsAt)}`,
      returnUrl: `${appUrl}/api/payments/razorpay/return/${sessionId}`,
      cancelUrl: `${appUrl}/insiders/sessions/${sessionId}?payment=cancelled`,
    });
  } catch (error) {
    getLogger().error('insiders.charge_unconfirmed', { sessionId, err: error });
    if (isPaidElsewhere()) {
      throw errors.conflict('The payment page did not open, so nothing was paid. Try again.');
    }
    throw errors.conflict(
      'We did not hear back about the payment and are checking it. Your slot is kept until we know. Look at My sessions in a few minutes.',
    );
  }
  if (charge.status === 'needs_buyer') return charge.checkout;
  if (charge.status !== 'succeeded') {
    await inSqlTransaction(async (tx) => {
      const row = await lockSession(tx, sessionId);
      if (row?.status === 'held') await updateSession(tx, sessionId, { payment_started_at: null });
    });
    throw errors.conflict('The payment did not go through. Nothing was booked. Try again.');
  }
  const outcome = await recordCharge(sessionId, charge, now);
  if (outcome === 'returned') {
    throw errors.conflict(
      'The slot was let go before the payment arrived. You get a full refund. Pick a time again.',
    );
  }
  return null;
}
