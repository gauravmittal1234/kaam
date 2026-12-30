import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { accountBalance, listPayoutLines } from '@/modules/ledger';
import { assertCandidate, findVisibleInsider, INSIDER_NOT_FOUND } from './access';
import {
  COMMENT_MAX,
  REFERRAL_ANSWERS,
  REPORT_CATEGORIES,
  REPORTS_PER_DAY,
  SESSION_NOTE_MAX,
  type ReportCategory,
} from './constants';
import { parseInput } from './input';
import { sessionIdOf, settle } from './money';
import { countReportsSince, insertFeedback, insertReport, loadNote, saveNote } from './queries';
import { changeSession, isFeedbackOpen } from './sessions';

/** After a session: private feedback, reports to Rolish, and what an insider is owed. */

interface At {
  now?: Date;
}

const longText = z
  .string()
  .trim()
  .max(COMMENT_MAX, `Keep this under ${COMMENT_MAX} characters.`)
  .default('');
const feedbackSchema = z.object({
  rating: z.number('Pick a rating from 1 to 5.').int().min(1).max(5),
  referralAnswer: z.enum(REFERRAL_ANSWERS, 'Answer the question about referrals.'),
  comment: longText,
});

/**
 * What the candidate thought. Only Rolish reads it; the insider is not told. It also says
 * the session took place, so the payout is settled now, unless money was asked for a
 * referral, the insider said they did not come, or something else is open: then a person
 * looks first.
 */
export async function giveFeedback(
  userId: number,
  sessionId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  const feedback = parseInput(feedbackSchema, input);
  await changeSession(userId, sessionId, 'candidate', async (tx, session) => {
    if (!isFeedbackOpen(session, now)) {
      throw errors.conflict('Feedback can be given once the session is over, for two weeks.');
    }
    if (!(await insertFeedback(tx, { sessionId, ...feedback }))) {
      throw errors.conflict('You have already given feedback on this session.');
    }
    if (feedback.referralAnswer === 'asked_for_money') {
      await insertReport(tx, {
        reporterUserId: userId,
        aboutUserId: session.insiderUserId,
        sessionId,
        category: 'paid_referral',
        details: feedback.comment,
        now,
      });
      return;
    }
    const isClear = !session.hasOpenReport && session.insiderSaysAbsentAt === null;
    if (session.status === 'confirmed' && isClear) await settle(tx, session, 'completed', now);
  });
}

const reportSchema = z.object({
  category: z.enum(REPORT_CATEGORIES, 'Pick what is wrong.'),
  details: longText,
});
const subjectSchema = z.union([
  z.object({ sessionId: z.number().int().positive() }),
  z.object({ insiderId: z.number().int().positive() }),
]);

async function addReport(
  tx: Sql,
  report: {
    reporterUserId: number;
    aboutUserId: number;
    sessionId: number | null;
    category: ReportCategory;
    details: string;
    now: Date;
  },
): Promise<number> {
  await lockKey(tx, `insider-reports:${report.reporterUserId}`);
  const dayAgo = new Date(report.now.getTime() - 24 * 60 * 60_000);
  if ((await countReportsSince(tx, report.reporterUserId, dayAgo)) >= REPORTS_PER_DAY) {
    throw errors.rateLimited('You have sent many reports today. Try again tomorrow.');
  }
  return insertReport(tx, report);
}

/** Tell Rolish about the other person in a session, or about an insider's page. */
export async function reportProblem(
  userId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<{ reportId: number }> {
  const viewer = await assertCandidate(userId);
  const report = parseInput(reportSchema, input);
  const subject = parseInput(subjectSchema, input);
  let reportId: number;
  if ('sessionId' in subject) {
    const { sessionId } = subject;
    reportId = await changeSession(userId, sessionId, 'either', (tx, session, side) =>
      addReport(tx, {
        reporterUserId: userId,
        aboutUserId: side === 'candidate' ? session.insiderUserId : session.candidateUserId,
        sessionId,
        ...report,
        now,
      }),
    );
  } else {
    const insider = await findVisibleInsider(viewer, subject.insiderId, now);
    if (!insider) throw errors.notFound(INSIDER_NOT_FOUND);
    reportId = await inSqlTransaction((tx) =>
      addReport(tx, {
        reporterUserId: userId,
        aboutUserId: insider.userId,
        sessionId: null,
        ...report,
        now,
      }),
    );
  }
  await recordAudit({
    actorUserId: userId,
    action: 'insider.reported',
    subjectType: 'insider_report',
    subjectId: reportId,
    detail: { category: report.category },
  });
  return { reportId };
}

/**
 * What a person wrote for themselves about a session, on either side. The other one never sees it
 * and nor does Rolish. Empty text takes it away.
 */
export async function saveSessionNote(
  userId: number,
  sessionId: number,
  input: unknown,
): Promise<void> {
  const body = parseInput(
    z
      .string()
      .trim()
      .max(SESSION_NOTE_MAX, `Keep your notes under ${SESSION_NOTE_MAX} characters.`),
    input,
  );
  await changeSession(userId, sessionId, 'either', (tx) =>
    saveNote(tx, { userId, sessionId, body }),
  );
}

export async function getSessionNote(userId: number, sessionId: number): Promise<string> {
  await assertCandidate(userId);
  return loadNote(userId, sessionId);
}

export interface PayoutBalance {
  /** What Rolish would owe this insider if payments were live. */
  balancePaise: number;
  lines: { sessionId: number; amountPaise: number; at: Date }[];
}

export async function getPayoutBalance(userId: number): Promise<PayoutBalance> {
  await assertCandidate(userId);
  const [balance, lines] = await Promise.all([
    accountBalance('insider_payable', userId),
    listPayoutLines(userId),
  ]);
  return {
    balancePaise: -balance || 0,
    lines: lines
      .filter((line) => line.reference.startsWith('session:'))
      .map((line) => ({
        sessionId: sessionIdOf(line.reference),
        amountPaise: line.amountPaise,
        at: line.occurredAt,
      })),
  };
}
