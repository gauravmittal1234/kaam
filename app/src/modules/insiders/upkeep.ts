import { inSqlTransaction } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { forgetCandidateWorkEmails, listHiringWorkEmails } from '@/modules/hiring';
import { checkPayment, arePaymentsOn, isPaidElsewhere } from './booking';
import { checkedSince } from './access';
import { CHECK_NOTICE_DAYS, SETTLE_AFTER_HOURS } from './constants';
import { sendRefunds, settle } from './money';
import { tell, tellCheckEnds } from './notices';
import type { SettlementCause } from './policy';
import { runPayouts } from './payouts';
import { checkEndOf, hashWorkEmail } from './profile';
import {
  claimCheckNotices,
  claimReminders,
  endChecks,
  expireSession,
  forgetWordsOfClosed,
  loadCheckedHashes,
  loadHoldsToEnd,
  loadIdsToSettle,
  loadSession,
  lockSession,
  updateSession,
  type ReminderRow,
  type SessionRow,
} from './queries';
import { formatDate, formatWhen, indiaDateOf } from './schedule';

/**
 * The recurring background run: end holds, find lost payments, remind, settle, send
 * refunds, and keep the work-email check honest. Every step can be repeated or run twice at
 * once, and one session that fails does not stop the others.
 */

const BATCH = 200;
const HOUR = 60 * 60_000;
/**
 * A payment that has not shown up this long after its hold ended is not coming. Razorpay can
 * hear from a bank up to three days late.
 */
const lateChargeHours = () => (isPaidElsewhere() ? 4 * 24 : 1);

async function each(ids: number[], event: string, work: (id: number) => Promise<unknown>) {
  let done = 0;
  for (const id of ids) {
    try {
      if ((await work(id)) !== false) done += 1;
    } catch (error) {
      getLogger().error(event, { sessionId: id, err: error });
    }
  }
  return done;
}

async function endHold(id: number, now: Date): Promise<boolean> {
  const session = await loadSession(id);
  if (!session) return false;
  if (session.paymentStartedAt) {
    // With payments off there is nobody to ask. The hold waits until they are back, or until
    // a person lets it go: it is on their list (`listWaitingSessions`).
    if (!arePaymentsOn()) return false;
    if ((await checkPayment(id, { now })) !== 'none') return true;
  }
  await inSqlTransaction(async (tx) => {
    const row = await lockSession(tx, id);
    if (!row || row.chargeId) return;
    if (row.status === 'held') await expireSession(tx, id);
    const isLast = now.getTime() >= row.holdExpiresAt.getTime() + lateChargeHours() * HOUR;
    await updateSession(tx, id, {
      charge_looked_at: now,
      ...(isLast ? { charge_checked_at: now } : {}),
    });
  });
  return true;
}

/** What a reminder adds to the time, for each of the two. */
function reminderFor(session: ReminderRow): { candidate: string; insider: string } {
  if (session.isMoveRequested) {
    return {
      candidate:
        'The other person asked for another time and you have not picked one yet. Pick one on the session page before the start, or cancel for a full refund.',
      insider:
        'You asked for another time and the other person has not picked one yet. Until they do, the session stays as it is.',
    };
  }
  return session.hasLink
    ? {
        candidate: 'The meeting link is on the session page from an hour before the start.',
        insider: '',
      }
    : {
        candidate:
          'There is no meeting link yet. We have reminded the other person. It appears on the session page once they add it.',
        insider:
          'You have not added a meeting link yet: the other person cannot join without one, and nothing is paid out until a person at Rolish has looked.',
      };
}

async function remind(kind: 'day' | 'hour', now: Date): Promise<number> {
  const due = await claimReminders(kind, now);
  for (const session of due) {
    const when = formatWhen(session.startsAt);
    const subject = `Your session is ${kind === 'day' ? 'coming up' : 'within the hour'}: ${when}`;
    const more = reminderFor(session);
    const starts = `Your session starts on ${when}.`;
    await tell(session.candidateUserId, {
      sessionId: session.id,
      subject,
      text: `${starts} ${more.candidate}`,
    });
    await tell(session.insiderUserId, {
      sessionId: session.id,
      subject,
      text: `${starts} ${more.insider}`.trim(),
    });
  }
  return due.length;
}

/** What a session comes to by itself. Null: a person has to decide (`waitsFor`). */
function undisputedCause(session: SessionRow): SettlementCause | null {
  if (session.waitsFor) return null;
  if (session.candidateSaysAbsentAt) return 'insider_no_show';
  if (session.insiderSaysAbsentAt) return 'candidate_no_show';
  return 'completed';
}

async function settleIfDue(id: number, now: Date): Promise<boolean> {
  return inSqlTransaction(async (tx) => {
    // Read again under the lock: a report or a claim may have arrived since.
    const session = await lockSession(tx, id);
    if (session?.status !== 'confirmed' || session.hasOpenReport) return false;
    const last = Math.max(
      session.endsAt.getTime(),
      session.candidateSaysAbsentAt?.getTime() ?? 0,
      session.insiderSaysAbsentAt?.getTime() ?? 0,
    );
    const cause = undisputedCause(session);
    if (!cause || now.getTime() < last + SETTLE_AFTER_HOURS * HOUR) return false;
    await settle(tx, session, cause, now);
    return true;
  });
}

/** A check that runs out takes an insider off the list, so they hear of it in time. */
async function noticeEndingChecks(now: Date): Promise<number> {
  const after = checkedSince(now);
  const before = new Date(after.getTime() + CHECK_NOTICE_DAYS * 24 * HOUR);
  const due = await claimCheckNotices({ after, before }, now);
  for (const { userId, checkedAt } of due) {
    await tellCheckEnds(userId, formatDate(indiaDateOf(checkEndOf(checkedAt))));
  }
  return due.length;
}

/** An address that now acts for the company as a hiring user cannot also be an insider's. */
async function endConflictingChecks(): Promise<void> {
  const checks = await loadCheckedHashes();
  const emails = await listHiringWorkEmails([...new Set(checks.map((check) => check.companyId))]);
  const hiring = new Set(emails.map(hashWorkEmail));
  const ended = checks.map((check) => check.hash).filter((hash) => hiring.has(hash));
  if (ended.length > 0) await endChecks(ended);
}

export async function runInsiderUpkeep({ now = new Date() }: { now?: Date } = {}): Promise<{
  holdsEnded: number;
  reminded: number;
  settled: number;
  refundsSent: number;
  payoutsSent: number;
}> {
  const result = {
    holdsEnded: await each(await loadHoldsToEnd(now, BATCH), 'insiders.hold_not_ended', (id) =>
      endHold(id, now),
    ),
    reminded: (await remind('day', now)) + (await remind('hour', now)),
    settled: await each(
      await loadIdsToSettle(new Date(now.getTime() - SETTLE_AFTER_HOURS * HOUR), BATCH),
      'insiders.session_not_settled',
      (id) => settleIfDue(id, now),
    ),
    refundsSent: await sendRefunds(now),
    payoutsSent: await runPayouts(now),
  };
  await forgetWordsOfClosed();
  await endConflictingChecks();
  await noticeEndingChecks(now);
  await forgetCandidateWorkEmails(new Date(now.getTime() - 24 * HOUR));
  if (Object.values(result).some((count) => count > 0)) {
    getLogger().info('insiders.upkeep', result);
  }
  return result;
}
