import { inSqlTransaction } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { forgetCandidateWorkEmails, listHiringWorkEmails } from '@/modules/hiring';
import { getPorts } from '@/ports/registry';
import { isBookingOn, recordCharge } from './booking';
import { SETTLE_AFTER_HOURS } from './constants';
import { referenceOf, sendRefunds, settle } from './money';
import { tell } from './notices';
import type { SettlementCause } from './policy';
import { hashWorkEmail } from './profile';
import {
  claimReminders,
  endChecks,
  expireSession,
  loadCheckedHashes,
  loadHoldsToEnd,
  loadIdsToSettle,
  loadSession,
  lockSession,
  updateSession,
  type SessionRow,
} from './queries';
import { formatWhen } from './schedule';

/**
 * The recurring background run: end holds, find lost payments, remind, settle, send
 * refunds, and keep the work-email check honest. Every step can be repeated or run twice at
 * once, and one session that fails does not stop the others.
 */

const BATCH = 200;
const HOUR = 60 * 60_000;
/** A payment that has not shown up this long after its hold ended is not coming. */
const LATE_CHARGE_HOURS = 1;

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

async function endHold(id: number, now: Date): Promise<void> {
  const session = await loadSession(id);
  if (!session) return;
  if (session.paymentStartedAt) {
    // With payments off there is nobody to ask, so the hold waits until they are back.
    if (!isBookingOn()) return;
    const charge = await getPorts().payments.findCharge(referenceOf(id));
    if (charge?.status === 'succeeded') {
      await recordCharge(id, charge, now);
      return;
    }
  }
  await inSqlTransaction(async (tx) => {
    const row = await lockSession(tx, id);
    if (!row || row.chargeId) return;
    if (row.status === 'held') await expireSession(tx, id);
    if (now.getTime() >= row.holdExpiresAt.getTime() + LATE_CHARGE_HOURS * HOUR) {
      await updateSession(tx, id, { charge_checked_at: now });
    }
  });
}

async function remind(kind: 'day' | 'hour', now: Date): Promise<number> {
  const due = await claimReminders(kind, now);
  for (const session of due) {
    const when = formatWhen(session.startsAt);
    const subject = `Your session is ${kind === 'day' ? 'coming up' : 'within the hour'}: ${when}`;
    await tell(session.candidateUserId, {
      sessionId: session.id,
      subject,
      text: `Your session starts on ${when}. The meeting link is on the session page from an hour before the start.`,
    });
    await tell(session.insiderUserId, {
      sessionId: session.id,
      subject,
      text: `Your session starts on ${when}.${session.hasLink ? '' : ' You have not added a meeting link yet: the other person cannot join without one.'}`,
    });
  }
  return due.length;
}

/** What a session that nobody disputes comes to. Null: a person has to decide. */
function undisputedCause(session: SessionRow): SettlementCause | null {
  const { candidateSaysAbsentAt, insiderSaysAbsentAt } = session;
  if (candidateSaysAbsentAt && insiderSaysAbsentAt) return null;
  if (candidateSaysAbsentAt) return 'insider_no_show';
  if (insiderSaysAbsentAt) return 'candidate_no_show';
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
  };
  await endConflictingChecks();
  await forgetCandidateWorkEmails(new Date(now.getTime() - 24 * HOUR));
  if (Object.values(result).some((count) => count > 0)) {
    getLogger().info('insiders.upkeep', result);
  }
  return result;
}
