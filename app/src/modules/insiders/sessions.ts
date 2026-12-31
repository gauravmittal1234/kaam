import { recordAudit } from '@/lib/audit';
import { inSqlTransaction, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { hostOfLink, isPlainHttpsLink } from '@/lib/web-link';
import { assertCandidate, firstNameOf, SESSION_NOT_FOUND } from './access';
import {
  assertSlotFree,
  arePaymentsOn,
  isPaidElsewhere,
  lockPeople,
  overlapError,
  slotTime,
} from './booking';
import {
  ABSENCE_AFTER_MINUTES,
  FEEDBACK_DAYS,
  formatPaise,
  LINK_CLOSES_MINUTES,
  LINK_MAX,
  LINK_OPENS_MINUTES,
  MAX_MOVES,
  type SessionSide,
  type SessionStatus,
  type WaitReason,
} from './constants';
import { parseInput } from './input';
import { settle, settledTotals } from './money';
import { tell } from './notices';
import { isFreeToCancel, settlementFor, type SettlementCause } from './policy';
import {
  expireHoldsOfInsider,
  expireRunOutHolds,
  insertReport,
  loadBusy,
  loadHours,
  loadSession,
  loadSessionsOf,
  expireOwnHolds,
  loadComingBookings,
  loadHasPlace,
  loadUpcomingIds,
  lockSession,
  updateSession,
  type SessionRow,
} from './queries';
import { formatWhen, indiaDateOf, slotStarts } from './schedule';

/** A booked session, seen and changed by its two people. To anyone else it does not exist. */

interface At {
  now?: Date;
}
const MINUTE = 60_000;
const NOT_CONFIRMED = 'This session is no longer open to changes.';
const STARTED = 'This session has already started.';

const sideOf = (session: SessionRow, userId: number): SessionSide | null => {
  if (session.candidateUserId === userId) return 'candidate';
  // Before payment there is nothing for the insider to see.
  const isPaid = session.status !== 'held' && session.status !== 'expired';
  return session.insiderUserId === userId && isPaid ? 'insider' : null;
};

/** Change one of the caller's sessions. `side` limits it to the candidate or the insider. */
export async function changeSession<T>(
  userId: number,
  sessionId: number,
  side: SessionSide | 'either',
  work: (tx: Sql, session: SessionRow, side: SessionSide) => Promise<T>,
): Promise<T> {
  await assertCandidate(userId);
  return inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    const own = session ? sideOf(session, userId) : null;
    if (!session || !own || (side !== 'either' && side !== own)) {
      throw errors.notFound(SESSION_NOT_FOUND);
    }
    return work(tx, session, own);
  });
}

// --- reading -----------------------------------------------------------------------

export interface SessionView {
  sessionId: number;
  insiderId: number;
  side: SessionSide;
  status: SessionStatus;
  otherName: string;
  roleTitle: string;
  companyId: number;
  companyName: string;
  minutes: number;
  startsAt: Date;
  endsAt: Date;
  /** For the candidate. Null for the insider. */
  pricePaise: number | null;
  /** For the insider. Null for the candidate. */
  payoutPaise: number | null;
  /** It is over, and this candidate can still say how it went. */
  canGiveFeedback: boolean;
}

export interface SessionDetail extends SessionView {
  note: string;
  holdExpiresAt: Date | null;
  /** A payment was started and its answer is not known yet. */
  isPaymentChecking: boolean;
  /** Nobody can look it up for now: payments are switched off. */
  isPaymentCheckPaused: boolean;
  /** missing: none given. waiting: given, too early. open: shown. closed: too late. */
  linkState: 'missing' | 'waiting' | 'open' | 'closed';
  meetingLink: string | null;
  linkHost: string | null;
  isMoveRequested: boolean;
  movesLeft: number;
  canCancel: boolean;
  /** What the candidate would get back by cancelling now. Null when it does not apply. */
  refundIfCancelledPaise: number | null;
  canMove: boolean;
  /** Free times to move to, as ISO instants. Only when `canMove`. */
  moveSlots: string[];
  canAskToMove: boolean;
  canSetLink: boolean;
  canSayAbsent: boolean;
  /** You said the other person did not come. */
  youSaidAbsent: boolean;
  /** The other person says you did not come. */
  otherSaidAbsent: boolean;
  hasFeedback: boolean;
  /** The other person said you did not come, and you can say that you did. */
  canObject: boolean;
  youObjected: boolean;
  /** You said the other person did not come, and they say they did. */
  otherObjected: boolean;
  /** Someone at Rolish has to look before the money is settled. */
  isUnderReview: boolean;
  /** Over, and not settled by itself, because of this. Null while it is not over. */
  waitsFor: Exclude<WaitReason, 'disputed'> | null;
  cancelledBy: SessionRow['cancelledBy'];
  /** Settled amounts for this side: the refund for the candidate, the payout for the insider. */
  settledPaise: number | null;
}

function toView(session: SessionRow, side: SessionSide, now: Date): SessionView {
  return {
    sessionId: session.id,
    insiderId: session.insiderProfileId,
    side,
    status: session.status,
    otherName: side === 'candidate' ? session.insiderName : firstNameOf(session.candidateName),
    roleTitle: session.roleTitle,
    companyId: session.companyId,
    companyName: session.companyName,
    minutes: session.minutes,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    pricePaise: side === 'candidate' ? session.pricePaise : null,
    payoutPaise: side === 'insider' ? session.payoutPaise : null,
    canGiveFeedback: side === 'candidate' && !session.hasFeedback && isFeedbackOpen(session, now),
  };
}

function linkFor(session: SessionRow, side: SessionSide, now: Date) {
  const link = session.meetingLink;
  const isOver =
    session.status !== 'confirmed' ||
    now.getTime() > session.endsAt.getTime() + LINK_CLOSES_MINUTES * MINUTE;
  const isEarly = now.getTime() < session.startsAt.getTime() - LINK_OPENS_MINUTES * MINUTE;
  const linkState = isOver ? 'closed' : !link ? 'missing' : isEarly ? 'waiting' : 'open';
  const isShown = side === 'insider' ? !isOver : linkState === 'open';
  const meetingLink = isShown ? link : null;
  return {
    linkState,
    meetingLink,
    linkHost: meetingLink ? hostOfLink(meetingLink) : null,
  } as const;
}

const canStillMove = (session: SessionRow, now: Date) =>
  session.status === 'confirmed' &&
  session.startsAt > now &&
  (session.moveRequestedAt !== null ||
    (isFreeToCancel(session.startsAt, now) && session.moveCount < MAX_MOVES));

/**
 * Before the start, always. After it, only a candidate whose insider asked to move and who
 * never picked a time: they were promised a full refund, and silence does not take it away.
 * Not once they said it took place, or while a person at Rolish is looking.
 */
const canStillCancel = (session: SessionRow, side: SessionSide, now: Date) =>
  session.status === 'confirmed' &&
  (now < session.startsAt ||
    (side === 'candidate' &&
      session.moveRequestedAt !== null &&
      !session.hasFeedback &&
      !session.hasOpenReport));

const refundIfCancelled = (session: SessionRow, now: Date): number =>
  settlementFor({
    cause: 'candidate_cancelled',
    pricePaise: session.pricePaise,
    payoutPaise: session.payoutPaise,
    startsAt: session.startsAt,
    at: now,
    moveRequested: session.moveRequestedAt !== null,
  }).refundPaise;

/** "They did not come" was said of this person, and they have not answered. */
const canObject = (session: SessionRow, side: SessionSide) => {
  const isCandidate = side === 'candidate';
  const isAccused = isCandidate ? session.insiderSaysAbsentAt : session.candidateSaysAbsentAt;
  const hasAnswered = isCandidate
    ? session.candidateSaysAbsentAt || session.candidateObjectedAt || session.hasFeedback
    : session.insiderSaysAbsentAt || session.insiderObjectedAt;
  return session.status === 'confirmed' && isAccused !== null && !hasAnswered;
};

const canClaimAbsence = (session: SessionRow, now: Date) =>
  session.status === 'confirmed' &&
  now.getTime() >= session.startsAt.getTime() + ABSENCE_AFTER_MINUTES * MINUTE;

export async function getSession(
  userId: number,
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<SessionDetail | null> {
  await assertCandidate(userId);
  const session = await loadSession(sessionId);
  const side = session ? sideOf(session, userId) : null;
  if (!session || !side) return null;
  const isCandidate = side === 'candidate';
  const isBefore = session.status === 'confirmed' && now < session.startsAt;
  const canMove = isCandidate && canStillMove(session, now);
  const canCancel = canStillCancel(session, side, now);
  const ownClaim = isCandidate ? session.candidateSaysAbsentAt : session.insiderSaysAbsentAt;
  const otherClaim = isCandidate ? session.insiderSaysAbsentAt : session.candidateSaysAbsentAt;
  let moveSlots: string[] = [];
  if (canMove) {
    const [hours, busy] = await Promise.all([
      loadHours([session.insiderProfileId], indiaDateOf(now)),
      loadBusy([session.insiderUserId, userId], now, { exceptSessionId: session.id }),
    ]);
    const { weekly, changes } = hours.get(session.insiderProfileId) ?? { weekly: [], changes: [] };
    moveSlots = slotStarts({ weekly, changes, minutes: session.minutes, now, busy })
      .filter((slot) => slot.getTime() !== session.startsAt.getTime())
      .map((slot) => slot.toISOString());
  }
  const isSettled = session.settledAt !== null;
  const totals = isSettled
    ? await inSqlTransaction((tx) => settledTotals(tx, session))
    : { refundPaise: 0, payoutPaise: 0 };
  const isLateCharge = session.status === 'expired' && session.chargeId !== null;
  return {
    ...toView(session, side, now),
    ...linkFor(session, side, now),
    note: session.note,
    holdExpiresAt: session.status === 'held' ? session.holdExpiresAt : null,
    // With a payment page elsewhere, starting is not paying: they may turn back and start again.
    isPaymentChecking:
      session.status === 'held' && session.paymentStartedAt !== null && !isPaidElsewhere(),
    isPaymentCheckPaused:
      session.status === 'held' && session.paymentStartedAt !== null && !arePaymentsOn(),
    isMoveRequested: session.status === 'confirmed' && session.moveRequestedAt !== null,
    movesLeft: Math.max(0, MAX_MOVES - session.moveCount),
    canCancel,
    refundIfCancelledPaise: canCancel && isCandidate ? refundIfCancelled(session, now) : null,
    canMove,
    moveSlots,
    canAskToMove: isBefore && !isCandidate && session.moveRequestedAt === null,
    canSetLink: !isCandidate && session.status === 'confirmed' && now < session.endsAt,
    canSayAbsent: canClaimAbsence(session, now) && ownClaim === null,
    youSaidAbsent: ownClaim !== null,
    otherSaidAbsent: otherClaim !== null,
    hasFeedback: isCandidate && session.hasFeedback,
    canObject: canObject(session, side),
    youObjected: (isCandidate ? session.candidateObjectedAt : session.insiderObjectedAt) !== null,
    otherObjected: (isCandidate ? session.insiderObjectedAt : session.candidateObjectedAt) !== null,
    isUnderReview:
      session.status === 'confirmed' && (session.hasOpenReport || session.waitsFor === 'disputed'),
    waitsFor:
      session.status === 'confirmed' && now >= session.endsAt && session.waitsFor !== 'disputed'
        ? session.waitsFor
        : null,
    cancelledBy: session.cancelledBy,
    settledPaise: isLateCharge
      ? session.pricePaise
      : isSettled
        ? isCandidate
          ? totals.refundPaise
          : totals.payoutPaise
        : null,
  };
}

/** After the end, for two weeks, unless the candidate said nobody came. */
export const isFeedbackOpen = (session: SessionRow, now: Date): boolean =>
  (session.status === 'confirmed' || session.status === 'completed') &&
  session.candidateSaysAbsentAt === null &&
  now >= session.endsAt &&
  now.getTime() <= session.endsAt.getTime() + FEEDBACK_DAYS * 24 * 60 * MINUTE;

/** The caller's sessions on both sides: what is coming (soonest first) and what is over. */
export async function listSessions(
  userId: number,
  { now = new Date() }: At = {},
): Promise<{ upcoming: SessionView[]; past: SessionView[] }> {
  await assertCandidate(userId);
  const upcoming: SessionView[] = [];
  const past: SessionView[] = [];
  for (const session of await loadSessionsOf(userId, 200)) {
    const side = sideOf(session, userId);
    if (!side) continue;
    const isLiveHold =
      session.status === 'held' &&
      (session.holdExpiresAt > now || session.paymentStartedAt !== null);
    if (session.status === 'held' && !isLiveHold) continue;
    const isComing = isLiveHold || (session.status === 'confirmed' && now < session.endsAt);
    if (isComing) upcoming.unshift(toView(session, side, now));
    else past.push(toView(session, side, now));
  }
  return { upcoming, past };
}

// --- changing ------------------------------------------------------------------------

/** Where to meet. Kept to the two people: no message carries it. */
export async function setMeetingLink(
  userId: number,
  sessionId: number,
  linkInput: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  const link = typeof linkInput === 'string' ? linkInput.trim() : '';
  const told = await changeSession(userId, sessionId, 'insider', async (tx, session) => {
    if (session.status !== 'confirmed' || now >= session.endsAt) {
      throw errors.conflict(NOT_CONFIRMED);
    }
    if (link.length > LINK_MAX || !isPlainHttpsLink(link)) {
      throw errors.validation(
        'Enter the full meeting address, starting with https://. For example from Google Meet, Zoom or Teams.',
      );
    }
    await updateSession(tx, sessionId, { meeting_link: link });
    return session.meetingLink === null ? session : null;
  });
  if (told) {
    await tell(told.candidateUserId, {
      sessionId,
      subject: 'The meeting link for your session is ready',
      text: `The meeting link for your session on ${formatWhen(told.startsAt)} has been added. It is on the session page from an hour before the start.`,
    });
  }
}

/** The candidate picks another free time. */
export async function moveSession(
  userId: number,
  sessionId: number,
  startsAtInput: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  // Read first only to know whom to lock: people are always locked before sessions.
  const known = await loadSession(sessionId);
  if (known?.candidateUserId !== userId) throw errors.notFound(SESSION_NOT_FOUND);
  const startsAt = parseInput(slotTime, startsAtInput);
  try {
    await inSqlTransaction(async (tx) => {
      await lockPeople(tx, [known.insiderUserId, userId]);
      const session = await lockSession(tx, sessionId);
      if (session?.status !== 'confirmed') throw errors.conflict(NOT_CONFIRMED);
      if (now >= session.startsAt) throw errors.conflict(STARTED);
      const isAsked = session.moveRequestedAt !== null;
      if (!isAsked && !isFreeToCancel(session.startsAt, now)) {
        throw errors.conflict('A session can be moved up to 24 hours before it starts.');
      }
      if (!isAsked && session.moveCount >= MAX_MOVES) {
        throw errors.conflict('A session can be moved twice at most.');
      }
      if (startsAt.getTime() === session.startsAt.getTime()) {
        throw errors.conflict('That is the time you have now. Pick another one.');
      }
      await expireRunOutHolds(tx, [session.insiderUserId, userId], now);
      await assertSlotFree(
        tx,
        {
          insiderProfileId: session.insiderProfileId,
          insiderUserId: session.insiderUserId,
          candidateUserId: userId,
          minutes: session.minutes,
          startsAt,
          exceptSessionId: sessionId,
        },
        now,
      );
      await updateSession(tx, sessionId, {
        starts_at: startsAt,
        ends_at: new Date(startsAt.getTime() + session.minutes * MINUTE),
        move_count: session.moveCount + (isAsked ? 0 : 1),
        move_requested_at: null,
        day_reminder_sent_at: null,
        hour_reminder_sent_at: null,
      });
    });
  } catch (error) {
    throw overlapError(error);
  }
  await tell(known.insiderUserId, {
    sessionId,
    subject: `A session was moved to ${formatWhen(startsAt)}`,
    text: `Your session on ${formatWhen(known.startsAt)} is now on ${formatWhen(startsAt)}. Check that the meeting link still works for the new time.`,
  });
}

/** The insider cannot make it. The candidate picks a new time or takes a full refund. */
export async function askToMove(
  userId: number,
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  const asked = await changeSession(userId, sessionId, 'insider', async (tx, session) => {
    if (session.status !== 'confirmed') throw errors.conflict(NOT_CONFIRMED);
    if (now >= session.startsAt) throw errors.conflict(STARTED);
    if (session.moveRequestedAt) return null;
    await updateSession(tx, sessionId, { move_requested_at: now });
    return session;
  });
  if (asked) {
    await tell(asked.candidateUserId, {
      sessionId,
      subject: 'Please pick another time for your session',
      text: `The other person cannot make ${formatWhen(asked.startsAt)}. Pick another time on the session page, or cancel for a full refund. Until you do, the session stays as it is.`,
    });
  }
}

/**
 * Cancel. The amounts depend on the hour, so a candidate sends the refund they were shown
 * (null when they were shown none): if it would now be less, nothing changes and they are
 * told the new amount.
 */
export async function cancelSession(
  userId: number,
  sessionId: number,
  { now = new Date(), shownRefundPaise }: At & { shownRefundPaise?: number | null } = {},
): Promise<{ refundPaise: number }> {
  const { session, side, settlement } = await changeSession(
    userId,
    sessionId,
    'either',
    async (tx, row, own) => {
      if (row.status !== 'confirmed') throw errors.conflict(NOT_CONFIRMED);
      if (!canStillCancel(row, own, now)) throw errors.conflict(STARTED);
      const refund = refundIfCancelled(row, now);
      const isShown = shownRefundPaise === undefined || (shownRefundPaise ?? Infinity) <= refund;
      if (own === 'candidate' && !isShown) {
        throw errors.conflict(
          `Nothing was cancelled. The refund has changed: cancelling now gives you ${formatPaise(refund)} of ${formatPaise(row.pricePaise)} back.`,
        );
      }
      const cause = own === 'candidate' ? 'candidate_cancelled' : 'insider_cancelled';
      return { session: row, side: own, settlement: await settle(tx, row, cause, now) };
    },
  );
  await recordAudit({
    actorUserId: userId,
    action: 'insider_session.cancelled',
    subjectType: 'insider_session',
    subjectId: sessionId,
    detail: { side },
  });
  if (side === 'candidate') await tellCancelled(session, 'insider', settlement.payoutPaise > 0);
  else await tellCancelled(session, 'candidate', false);
  return { refundPaise: settlement.refundPaise };
}

async function tellCancelled(
  session: SessionRow,
  to: SessionSide,
  hasLatePayout: boolean,
): Promise<void> {
  const when = formatWhen(session.startsAt);
  await tell(to === 'candidate' ? session.candidateUserId : session.insiderUserId, {
    sessionId: session.id,
    subject: `Your session on ${when} was cancelled`,
    text:
      to === 'candidate'
        ? `Your session on ${when} was cancelled. You get a full refund.`
        : `Your session on ${when} was cancelled.${hasLatePayout ? ' It was less than 24 hours before the start, so half of your payout is added to your balance.' : ''}`,
  });
}

/** Cancel every coming session of one insider: they stopped, or Rolish suspended them. */
export async function cancelAllOf(
  insiderId: number,
  cause: Extract<SettlementCause, 'insider_cancelled' | 'rolish_cancelled'>,
  now: Date,
): Promise<number> {
  await inSqlTransaction((tx) => expireHoldsOfInsider(tx, insiderId));
  const cancelled = await cancelEach(await loadUpcomingIds(insiderId, now), cause, now);
  getLogger().info('insiders.sessions_cancelled', { insiderId, cancelled });
  return cancelled;
}

/** Cancel every coming session a person booked, as if they had cancelled each now. For account deletion. */
export async function cancelBookingsOf(candidateUserId: number, now: Date): Promise<void> {
  await inSqlTransaction((tx) => expireOwnHolds(tx, candidateUserId));
  for (const id of await loadComingBookings(candidateUserId, now)) {
    const done = await inSqlTransaction(async (tx) => {
      const session = await lockSession(tx, id);
      if (session?.status !== 'confirmed') return null;
      return { session, settlement: await settle(tx, session, 'candidate_cancelled', now) };
    });
    if (done) await tellCancelled(done.session, 'insider', done.settlement.payoutPaise > 0);
  }
}

/** Whether the person has a paid session still to come. They see its refund before they leave. */
export async function hasComingBooking(
  userId: number,
  { now = new Date() }: At = {},
): Promise<boolean> {
  await assertCandidate(userId);
  return (await loadComingBookings(userId, now)).length > 0;
}

/** Whether they are an insider or have a session, coming or past: they keep their way in. */
export async function hasInsiderPlace(userId: number): Promise<boolean> {
  await assertCandidate(userId);
  return loadHasPlace(userId);
}

/** Cancel these sessions, whoever gives them. Each candidate gets the whole price back. */
export const cancelByRolish = (ids: number[], now: Date): Promise<number> =>
  cancelEach(ids, 'rolish_cancelled', now);

async function cancelEach(
  ids: number[],
  cause: Extract<SettlementCause, 'insider_cancelled' | 'rolish_cancelled'>,
  now: Date,
): Promise<number> {
  let cancelled = 0;
  for (const id of ids) {
    const session = await inSqlTransaction(async (tx) => {
      const row = await lockSession(tx, id);
      if (row?.status !== 'confirmed') return null;
      await settle(tx, row, cause, now);
      return row;
    });
    if (!session) continue;
    cancelled += 1;
    await tellCancelled(session, 'candidate', false);
    if (cause === 'rolish_cancelled') await tellCancelled(session, 'insider', false);
  }
  return cancelled;
}

/**
 * "They did not come." One side saying it settles the session a day later unless the other
 * objects. When each says it of the other, or the insider had asked to move or gave no
 * meeting link, a person at Rolish decides.
 */
export async function sayAbsent(
  userId: number,
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  const told = await changeSession(userId, sessionId, 'either', async (tx, session, side) => {
    if (session.status !== 'confirmed') throw errors.conflict(NOT_CONFIRMED);
    if (!canClaimAbsence(session, now)) {
      throw errors.conflict(
        `Wait until ${ABSENCE_AFTER_MINUTES} minutes after the start before you say this.`,
      );
    }
    const isCandidate = side === 'candidate';
    const own = isCandidate ? session.candidateSaysAbsentAt : session.insiderSaysAbsentAt;
    const other = isCandidate ? session.insiderSaysAbsentAt : session.candidateSaysAbsentAt;
    if (own) return null;
    await updateSession(
      tx,
      sessionId,
      isCandidate ? { candidate_says_absent_at: now } : { insider_says_absent_at: now },
    );
    const otherUserId = isCandidate ? session.insiderUserId : session.candidateUserId;
    if (other && !session.hasOpenReport) {
      await insertReport(tx, {
        reporterUserId: userId,
        aboutUserId: otherUserId,
        sessionId,
        category: 'absence',
        details: '',
        now,
      });
    }
    const waitsFor = (await loadSession(sessionId, tx))?.waitsFor;
    return { otherUserId, startsAt: session.startsAt, isDisputed: other !== null, waitsFor };
  });
  if (!told) return;
  await tell(told.otherUserId, {
    sessionId,
    subject: 'Did your session take place?',
    text: told.isDisputed
      ? `You and the other person each say the other did not come to the session on ${formatWhen(told.startsAt)}. A person at Rolish will look at it. Nothing is settled until then.`
      : told.waitsFor
        ? `The other person says you did not come to the session on ${formatWhen(told.startsAt)}. Say what happened on the session page. Nothing is settled until a person at Rolish has looked.`
        : `The other person says you did not come to the session on ${formatWhen(told.startsAt)}. If that is not right, say so on the session page within 24 hours. After that it is settled as they said.`,
  });
}

/**
 * "I was there." Kept on the session itself: from here on only a person at Rolish settles it,
 * whatever becomes of any report. Saying it twice changes nothing.
 */
export async function objectToAbsence(
  userId: number,
  sessionId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  const told = await changeSession(userId, sessionId, 'either', async (tx, session, side) => {
    if (session.status !== 'confirmed') throw errors.conflict(NOT_CONFIRMED);
    const isCandidate = side === 'candidate';
    if (isCandidate ? session.candidateObjectedAt : session.insiderObjectedAt) return null;
    if (!canObject(session, side)) {
      throw errors.conflict('Nobody said that you did not come, or you have answered already.');
    }
    await updateSession(
      tx,
      sessionId,
      isCandidate ? { candidate_objected_at: now } : { insider_objected_at: now },
    );
    const otherUserId = isCandidate ? session.insiderUserId : session.candidateUserId;
    if (!session.hasOpenReport) {
      await insertReport(tx, {
        reporterUserId: userId,
        aboutUserId: otherUserId,
        sessionId,
        category: 'absence',
        details: '',
        now,
      });
    }
    return { otherUserId, startsAt: session.startsAt };
  });
  if (!told) return;
  await recordAudit({
    actorUserId: userId,
    action: 'insider_session.objected',
    subjectType: 'insider_session',
    subjectId: sessionId,
  });
  await tell(told.otherUserId, {
    sessionId,
    subject: 'Did your session take place?',
    text: `You said the other person did not come to the session on ${formatWhen(told.startsAt)}. They say they were there. A person at Rolish will look at it. Nothing is settled until then.`,
  });
}
