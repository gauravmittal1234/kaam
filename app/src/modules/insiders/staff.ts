import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { StaffQueue } from '@/modules/staff';
import { inSqlTransaction, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { SESSION_NOT_FOUND } from './access';
import { arePaymentsOn } from './booking';
import { SETTLE_AFTER_HOURS, type SessionStatus } from './constants';
import { parseInput } from './input';
import { correct, settle, settledTotals } from './money';
import type { Settlement, SettlementCause } from './policy';
import {
  expireSession,
  loadInsiders,
  loadReportNames,
  loadReports,
  loadWaiting,
  lockReport,
  lockSession,
  resolveReportRow,
  setSuspension,
  type FoundInsider,
  type ReportPerson,
  type ReportRow,
  type SessionRow,
  type WaitingRow,
} from './queries';
import { cancelAllOf } from './sessions';

/**
 * For Rolish's own people, through the staff desk (`src/app/(staff)`) and
 * `npm run review:insiders`.
 * These take no user and check no session: whoever calls them must have checked that the
 * person is staff. `by` is a name for the record. Nothing a user can reach calls them.
 */

interface By {
  by: string;
  now?: Date;
}
const labelSchema = z.string().trim().min(2, 'Say who is deciding.').max(80);

const audit = (action: string, subjectType: string, subjectId: number, detail: object) =>
  recordAudit({ action, subjectType, subjectId, detail: { ...detail } });

export type InsiderReport = ReportRow;

/** Open reports, oldest first. The details are the reporter's own words: show them escaped. */
export async function listInsiderReports(
  options: { includeResolved?: boolean; limit?: number } = {},
): Promise<InsiderReport[]> {
  return loadReports(options.includeResolved ?? false, options.limit ?? 200);
}

/**
 * Who reported whom, by the names they gave. Apart from the reports themselves, so that only a
 * page whose opening is on the record asks for it.
 */
export async function listReportNames(reportIds: number[]) {
  return reportIds.length > 0 ? loadReportNames(reportIds) : new Map<number, ReportNames>();
}
export type ReportNames = { by: ReportPerson; about: ReportPerson };

export type WaitingSession = WaitingRow;

/**
 * Sessions that no run of the worker will end. Disputed ones are here at once. Where the
 * insider asked to move and got no answer, or gave no meeting link, the candidate first has
 * a day to say what happened. A payment that cannot be looked up is here while payments are off.
 */
export async function listWaitingSessions(
  options: { now?: Date; limit?: number } = {},
): Promise<WaitingSession[]> {
  const now = options.now ?? new Date();
  const silentSince = new Date(now.getTime() - SETTLE_AFTER_HOURS * 60 * 60_000);
  return loadWaiting({ now, silentSince, arePaymentsOff: !arePaymentsOn() }, options.limit ?? 200);
}

async function withSession<T>(
  sessionId: number,
  work: (tx: Sql, session: SessionRow) => Promise<T>,
): Promise<T> {
  return inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!session) throw errors.notFound(SESSION_NOT_FOUND);
    return work(tx, session);
  });
}

/** Shared with the alerts. The law sets no time limit on these. */
export const insiderReportsQueue: StaffQueue = {
  key: 'insider_reports',
  label: 'Insider reports',
  quietMinutes: 30,
  load: async () =>
    (await listInsiderReports({ limit: 500 })).map(({ id }) => ({ id, clocks: [] })),
};

/** Shared with the alerts. No law sets a time limit, but two people's money waits on each. */
export const waitingSessionsQueue: StaffQueue = {
  key: 'insider_sessions_waiting',
  label: 'Insider sessions to decide',
  quietMinutes: 30,
  load: async (now) =>
    (await listWaitingSessions({ now, limit: 500 })).map(({ sessionId }) => ({
      id: sessionId,
      clocks: [],
    })),
};

export interface StaffSessionView {
  sessionId: number;
  insiderId: number;
  status: SessionStatus;
  startsAt: Date;
  minutes: number;
  pricePaise: number;
  payoutPaise: number;
  candidateSaysAbsent: boolean;
  insiderSaysAbsent: boolean;
  /** What it has refunded and paid out in total, or null when it is not settled. */
  settled: Settlement | null;
}

/** One session's state and money. No names, no note, no meeting link. */
export async function getSessionForStaff(sessionId: number): Promise<StaffSessionView> {
  return withSession(sessionId, async (tx, session) => ({
    sessionId: session.id,
    insiderId: session.insiderProfileId,
    status: session.status,
    startsAt: session.startsAt,
    minutes: session.minutes,
    pricePaise: session.pricePaise,
    payoutPaise: session.payoutPaise,
    candidateSaysAbsent: session.candidateSaysAbsentAt !== null,
    insiderSaysAbsent: session.insiderSaysAbsentAt !== null,
    settled: session.settledAt ? await settledTotals(tx, session) : null,
  }));
}

/** Decide what happened to a session that is not settled yet. The refund policy does the rest. */
export async function settleSessionByStaff(
  sessionId: number,
  cause: SettlementCause,
  { by, now = new Date() }: By,
): Promise<Settlement> {
  const label = parseInput(labelSchema, by);
  const settlement = await withSession(sessionId, async (tx, session) => {
    if (session.status !== 'confirmed') {
      throw errors.conflict('This session is already settled. Correct the amounts instead.');
    }
    return settle(tx, session, cause, now);
  });
  await audit('insider_session.settled_by_staff', 'insider_session', sessionId, {
    by: label,
    cause,
  });
  return settlement;
}

/**
 * Let go of a time whose payment cannot be looked up because payments are off. Nothing is
 * lost: once they are on again the worker still looks, and a payment it finds goes back.
 */
export async function releaseHoldByStaff(sessionId: number, { by }: By): Promise<void> {
  const label = parseInput(labelSchema, by);
  await withSession(sessionId, async (tx, session) => {
    if (session.status !== 'held' || arePaymentsOn()) {
      throw errors.conflict('Only a held time can be let go, and only while payments are off.');
    }
    await expireSession(tx, sessionId);
  });
  await audit('insider_session.released_by_staff', 'insider_session', sessionId, { by: label });
}

/**
 * Set what a settled session refunds and pays out in total. The same totals twice change
 * nothing. Money given back cannot be asked for again, so a refund can only grow.
 */
export async function adjustSession(
  sessionId: number,
  totals: { refundPaise: number; payoutPaise: number },
  { by, now = new Date() }: By,
): Promise<void> {
  const label = parseInput(labelSchema, by);
  await withSession(sessionId, async (tx, session) => {
    if (!session.settledAt) {
      throw errors.conflict('This session is not settled yet. Settle it first.');
    }
    const amount = (max: number, name: string) =>
      z.number().int().min(0).max(max, `The ${name} cannot be more than was agreed.`);
    const target = parseInput(
      z.object({
        refundPaise: amount(session.pricePaise, 'refund'),
        payoutPaise: amount(session.payoutPaise, 'payout'),
      }),
      totals,
    );
    if (target.refundPaise < (await settledTotals(tx, session)).refundPaise) {
      throw errors.validation('A refund that was given cannot be taken back.');
    }
    await correct(tx, session, target, now);
  });
  await audit('insider_session.adjusted', 'insider_session', sessionId, { by: label, ...totals });
}

/** Close a report. A session waiting on it settles on the next upkeep run. */
export async function resolveInsiderReport(
  reportId: number,
  { by, resolution, now = new Date() }: By & { resolution: 'no_action' | 'action_taken' },
): Promise<void> {
  const label = parseInput(labelSchema, by);
  await inSqlTransaction(async (tx) => {
    const report = await lockReport(tx, reportId);
    if (!report) throw errors.notFound('That report was not found.');
    if (report.isResolved) throw errors.conflict('That report is already closed.');
    const session = report.sessionId ? await lockSession(tx, report.sessionId) : null;
    // Closing one of these lets nothing settle the session: the person who closes it has to
    // say what happened, or the one who objected would lose without a decision.
    const isAboutAbsence = report.category === 'absence' && session && now >= session.startsAt;
    if (session?.status === 'confirmed' && (isAboutAbsence || session.waitsFor === 'disputed')) {
      throw errors.conflict(
        'They disagree about who came. Settle the session first, then close the report.',
      );
    }
    await resolveReportRow(tx, reportId, { resolution, by: label, now });
  });
  await audit('insider.report_resolved', 'insider_report', reportId, { by: label, resolution });
}

/** Hide an insider and cancel everything coming, with full refunds. */
export async function suspendInsider(
  insiderId: number,
  { by, reason, now = new Date() }: By & { reason: string },
): Promise<{ cancelled: number }> {
  const label = parseInput(labelSchema, by);
  const why = parseInput(z.string().trim().min(3, 'Give a reason.').max(200), reason);
  const isFound = await inSqlTransaction((tx) =>
    setSuspension(tx, insiderId, { at: now, by: label, reason: why }),
  );
  if (!isFound) throw errors.notFound('That insider was not found.');
  const cancelled = await cancelAllOf(insiderId, 'rolish_cancelled', now);
  await audit('insider.suspended', 'insider_profile', insiderId, { by: label, cancelled });
  return { cancelled };
}

export async function liftSuspension(insiderId: number, { by }: By): Promise<void> {
  const label = parseInput(labelSchema, by);
  if (!(await inSqlTransaction((tx) => setSuspension(tx, insiderId, null)))) {
    throw errors.notFound('That insider was not found.');
  }
  await audit('insider.suspension_lifted', 'insider_profile', insiderId, { by: label });
}

/**
 * Insiders by a part of their company's name: a person's name has no place in an address.
 * Without one: those who are suspended now.
 */
export async function findInsiders(company = ''): Promise<FoundInsider[]> {
  const wanted = company.trim().slice(0, 120);
  return loadInsiders(wanted ? `%${wanted.replace(/[\\%_]/g, '\\$&')}%` : null);
}
