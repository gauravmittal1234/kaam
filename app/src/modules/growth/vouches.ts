import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { builderOn, first, inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { loadCompanyStandings } from '@/modules/companies';
import { notifyCandidateOfApplication, type HiringActor } from '@/modules/hiring';
import { vouches } from './schema';
import {
  isSaw,
  LINE_LIMIT,
  lineProblem,
  SAW_KEYS,
  SAW_MOST,
  saysName,
  VOUCHES_A_DAY,
  type Saw,
  type VouchStatus,
} from './vouch-rules';

/**
 * The no that helps. A team that said no to somebody strong can vouch for them: one line and what
 * it saw. The candidate reads it first and decides. Only what they chose to show reaches another
 * team, with the kind of company, and its name only when both sides said yes to that.
 */

const NOT_FOUND = 'That application was not found.';
const input = z.object({
  line: z.string().max(1000),
  saw: z
    .array(z.enum(SAW_KEYS as [Saw, ...Saw[]]))
    .min(1)
    .max(SAW_MOST),
  mayNameCompany: z.boolean(),
});

export interface TeamVouch {
  line: string;
  saw: Saw[];
  mayNameCompany: boolean;
  authorName: string | null;
  createdAt: Date;
  /** Whether it shows is the candidate's own business: the team is told only that it reached them. */
  isRemoved: boolean;
}

/** How the team's company is named to others: its kind, and its name for the tick. */
export interface VouchFrom {
  companyName: string;
  kind: string;
}

/** The team's own vouch, and whether one can be written now. */
export async function getTeamVouch(
  actor: HiringActor,
  applicationId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ vouch: TeamVouch | null; canVouch: boolean; from: VouchFrom | null }> {
  const row = first(
    await sqlPool().query<{
      isTold: boolean;
      line: string | null;
      saw: string[] | null;
      mayNameCompany: boolean | null;
      authorName: string | null;
      createdAt: Date | null;
      status: VouchStatus | null;
      companyName: string;
      industry: string | null;
    }>(
      `SELECT a.stage = 'not_moving_forward' AND NOT EXISTS (SELECT 1 FROM application_events e
           WHERE e.application_id = a.id AND e.occurred_at > $3) AS "isTold",
         v.line, v.saw, v.may_name_company AS "mayNameCompany", u.display_name AS "authorName",
         v.created_at AS "createdAt", v.status, c.name AS "companyName", c.industry
       FROM applications a JOIN companies c ON c.id = a.company_id LEFT JOIN vouches v ON v.application_id = a.id
       LEFT JOIN users u ON u.id = v.author_user_id AND u.deleted_at IS NULL
       WHERE a.id = $1 AND a.company_id = $2`,
      [applicationId, actor.companyId, now],
    ),
  );
  if (!row) return { vouch: null, canVouch: false, from: null };
  const from = { companyName: row.companyName, kind: kindText(row.industry) };
  if (row.line === null || row.createdAt === null)
    return { vouch: null, canVouch: row.isTold, from };
  return {
    canVouch: false,
    from,
    vouch: {
      line: row.line,
      saw: (row.saw ?? []).filter(isSaw),
      mayNameCompany: row.mayNameCompany ?? false,
      authorName: row.authorName,
      createdAt: row.createdAt,
      isRemoved: row.status === 'removed',
    },
  };
}

export async function writeVouch(
  actor: HiringActor,
  applicationId: number,
  raw: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) throw errors.validation(`Choose up to ${SAW_MOST} things you saw.`);
  const line = parsed.data.line.replace(/\s+/g, ' ').trim();
  const { mayNameCompany } = parsed.data;
  const saw = [...new Set(parsed.data.saw)];
  const told = await inSqlTransaction(async (tx) => {
    await lockKey(tx, `vouch:company:${actor.companyId}`);
    const row = first(
      await tx.query<{
        candidateId: number;
        pitchId: number;
        candidateName: string;
        companyName: string;
        stage: string;
        isTold: boolean;
        today: number;
        has: boolean;
      }>(
        `SELECT a.candidate_user_id AS "candidateId", a.pitch_id AS "pitchId",
           a.candidate_name AS "candidateName", c.name AS "companyName", a.stage,
           NOT EXISTS (SELECT 1 FROM application_events e
             WHERE e.application_id = a.id AND e.occurred_at > $3) AS "isTold",
           (SELECT count(*)::int FROM vouches v WHERE v.company_id = $2
             AND v.created_at > $3::timestamptz - interval '1 day') AS today,
           EXISTS (SELECT 1 FROM vouches v WHERE v.application_id = a.id) AS has
         FROM applications a JOIN companies c ON c.id = a.company_id
         JOIN users u ON u.id = a.candidate_user_id AND u.deleted_at IS NULL
         WHERE a.id = $1 AND a.company_id = $2 FOR UPDATE OF a`,
        [applicationId, actor.companyId, now],
      ),
    );
    if (!row) throw errors.notFound(NOT_FOUND);
    if (row.stage !== 'not_moving_forward' || !row.isTold) {
      throw errors.conflict('You can vouch for somebody once they were told of your answer.');
    }
    if (row.has) throw errors.conflict('Your team has already vouched for them.');
    if (row.today >= VOUCHES_A_DAY) {
      throw errors.rateLimited(`Your team can vouch for ${VOUCHES_A_DAY} people a day.`);
    }
    const problem = lineProblem(line, { ...row, mayNameCompany });
    if (problem) throw errors.validation(problem);
    await builderOn(tx)
      .insert(vouches)
      .values({
        applicationId,
        companyId: actor.companyId,
        candidateUserId: row.candidateId,
        authorUserId: actor.userId,
        line: line.slice(0, LINE_LIMIT),
        saw,
        mayNameCompany,
        createdAt: now,
      });
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'vouch.written',
        subjectType: 'application',
        subjectId: applicationId,
      },
      builderOn(tx),
    );
    return row;
  });
  await notifyCandidateOfApplication(told.candidateId, {
    subject: 'A hiring team vouched for you',
    body: 'A team that did not move forward with you wrote down what it saw in your work. You decide whether other hiring teams see it.',
    path: `/tracker/${told.pitchId}`,
  });
}

/** The team takes it back, whoever wrote it. It is gone from every screen at once. */
export async function takeBackVouch(actor: HiringActor, applicationId: number): Promise<void> {
  const gone = await getDb()
    .delete(vouches)
    .where(
      and(
        eq(vouches.applicationId, applicationId),
        eq(vouches.companyId, actor.companyId),
        // One the candidate removed stays on record, so that they are not asked again.
        sql`${vouches.status} <> 'removed'`,
      ),
    )
    .returning({ id: vouches.id });
  if (gone.length === 0) throw errors.notFound('There is nothing to take back.');
  await recordAudit({
    actorUserId: actor.userId,
    action: 'vouch.taken_back',
    subjectType: 'application',
    subjectId: applicationId,
  });
}

export interface OwnVouch {
  id: number;
  pitchId: number;
  companyName: string;
  /** "Fintech". Null when Rolish does not know. */
  kind: string | null;
  line: string;
  saw: Saw[];
  mayNameCompany: boolean;
  status: Exclude<VouchStatus, 'removed'>;
  createdAt: Date;
}

/** The candidate's own, whatever they decided. They know which company it was. */
export async function listOwnVouches(userId: number): Promise<OwnVouch[]> {
  const { rows } = await sqlPool().query<OwnVouch>(
    `SELECT v.id, a.pitch_id AS "pitchId", c.name AS "companyName", c.industry AS kind, v.line, v.saw,
       v.may_name_company AS "mayNameCompany", v.status, v.created_at AS "createdAt"
     FROM vouches v JOIN applications a ON a.id = v.application_id
     JOIN companies c ON c.id = v.company_id
     WHERE v.candidate_user_id = $1 AND v.status <> 'removed' ORDER BY v.created_at DESC, v.id DESC`,
    [userId],
  );
  return rows.map((row) => ({ ...row, saw: row.saw.filter(isSaw) }));
}

export async function decideVouch(
  userId: number,
  vouchId: number,
  decision: 'show' | 'hide' | 'remove',
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const status = ({ show: 'shown', hide: 'hidden', remove: 'removed' } as const)[decision];
  const done = await getDb()
    .update(vouches)
    // Removed is for good: the words go, and only that there was one stays.
    .set({
      status,
      decidedAt: now,
      updatedAt: now,
      ...(decision === 'remove' ? { line: '', saw: [] } : {}),
    })
    .where(
      and(
        eq(vouches.id, vouchId),
        eq(vouches.candidateUserId, userId),
        sql`${vouches.status} <> 'removed'`,
      ),
    )
    .returning({ id: vouches.id });
  if (done.length === 0) throw errors.notFound('That was not found.');
  await recordAudit({ actorUserId: userId, action: `vouch.${status}` });
}

/** What another hiring team reads. Nothing here says who the person is. */
export interface ShownVouch {
  id: number;
  /** "Fintech company". */
  kind: string;
  companyName: string | null;
  /** Null when the words could tell who the person is. */
  line: string | null;
  saw: Saw[];
}

/** The ones each of these people chose to show, for their entry in Find people. */
export async function listShownVouches(
  userIds: number[],
  identifying: ReadonlyMap<number, string[]>,
  { exceptCompanyId = null }: { exceptCompanyId?: number | null } = {},
): Promise<Map<number, ShownVouch[]>> {
  const found = new Map<number, ShownVouch[]>();
  if (userIds.length === 0) return found;
  const { rows } = await sqlPool().query<{
    id: number;
    userId: number;
    companyId: number;
    kind: string | null;
    companyName: string | null;
    line: string;
    saw: string[];
  }>(
    `SELECT v.id, v.candidate_user_id AS "userId", v.company_id AS "companyId", c.industry AS kind, v.line, v.saw,
       CASE WHEN v.may_name_company THEN c.name END AS "companyName"
     FROM vouches v JOIN companies c ON c.id = v.company_id
     WHERE v.candidate_user_id = ANY($1) AND v.status = 'shown'
       AND ($2::int IS NULL OR v.company_id <> $2)
     ORDER BY v.created_at DESC, v.id DESC`,
    [userIds, exceptCompanyId],
  );
  // A company that Rolish has not checked, or has put on hold, vouches for nobody.
  const standings = await loadCompanyStandings(rows.map((row) => row.companyId));
  for (const { userId, companyId, kind, line, saw, ...row } of rows) {
    if (!standings.get(companyId)?.mayBeWrittenTo) continue;
    const names = identifying.get(userId) ?? [];
    found.set(userId, [
      ...(found.get(userId) ?? []),
      {
        ...row,
        kind: kindText(kind),
        line: names.some((name) => saysName(line, name)) ? null : line,
        saw: saw.filter(isSaw),
      },
    ]);
  }
  return found;
}

/** The kind of company as one phrase. */
export const kindText = (industry: string | null): string =>
  industry ? `${industry} company` : 'A company on Rolish';

/**
 * What other teams saw in the person behind an application to the caller's own company. Their name
 * is on it already, so the line needs no check for it.
 */
export async function listVouchesOnApplication(
  actor: HiringActor,
  applicationId: number,
): Promise<ShownVouch[]> {
  const row = first(
    await sqlPool().query<{ userId: number }>(
      'SELECT candidate_user_id AS "userId" FROM applications WHERE id = $1 AND company_id = $2',
      [applicationId, actor.companyId],
    ),
  );
  if (!row) return [];
  const found = await listShownVouches([row.userId], new Map(), {
    exceptCompanyId: actor.companyId,
  });
  return found.get(row.userId) ?? [];
}
