import { and, eq, isNull, sql } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { companies, roles, users } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { COMPANY_IS_REVIEWED, lockCompanyStanding } from '@/modules/companies';
import type { HiringActor } from './access';
import { insertStageEvent, updateStage } from './application-queries';
import { inTransaction } from './queries';
import { applications, type ApplicationStage } from './schema';
import { assertMayHandleApplicants, lockActorCompany } from './standing';

/**
 * For the modules that arrange something between a hiring team and a candidate about one
 * application (interviews, offers). Each opens the application under a row lock, so the
 * two sides take turns, and checks the caller's right to it inside that transaction.
 */

export interface SharedApplication {
  id: number;
  stage: ApplicationStage;
  companyId: number;
  companyName: string;
  roleTitle: string;
  candidateUserId: number;
  pitchId: number;
  /** False while Rolish has not reviewed the company, or has it on hold. */
  isCompanyReviewed: boolean;
}

/** For a query that joins `companies`: the company exists and is reviewed. True where there is no company at all. */
export const COMPANY_MAY_ACT = sql<boolean>`(${companies.deletedAt} IS NULL AND ${COMPANY_IS_REVIEWED})`;

const NOT_FOUND = 'That application was not found.';

async function lockApplication(
  tx: DbOrTx,
  applicationId: number,
  side: { companyId: number } | { candidateUserId: number },
): Promise<SharedApplication> {
  const [row] = await tx
    .select({
      id: applications.id,
      stage: applications.stage,
      companyId: applications.companyId,
      companyName: companies.name,
      roleTitle: roles.title,
      candidateUserId: applications.candidateUserId,
      pitchId: applications.pitchId,
    })
    .from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(
      and(
        eq(applications.id, applicationId),
        'companyId' in side
          ? eq(applications.companyId, side.companyId)
          : eq(applications.candidateUserId, side.candidateUserId),
      ),
    )
    .limit(1)
    .for('update', { of: applications });
  if (!row) throw errors.notFound(NOT_FOUND);
  const standing = await lockCompanyStanding(tx, row.companyId);
  return { ...row, isCompanyReviewed: standing?.isReviewed ?? false };
}

/**
 * Work on one application of the actor's company. The actor was checked when the request
 * began; this asks again, under a lock, that they still act for a reviewed company.
 */
export function withCompanyApplication<T>(
  actor: HiringActor,
  applicationId: number,
  work: (tx: DbOrTx, application: SharedApplication) => Promise<T>,
): Promise<T> {
  return inTransaction(async (tx) => {
    assertMayHandleApplicants(await lockActorCompany(tx, actor));
    return work(tx, await lockApplication(tx, applicationId, { companyId: actor.companyId }));
  });
}

/**
 * Work on one of the candidate's own applications. This works while the company is not
 * reviewed, so that they can still decline and cancel: ask `isCompanyReviewed` before
 * anything that would bind them to the company.
 */
export function withOwnApplication<T>(
  candidateUserId: number,
  applicationId: number,
  work: (tx: DbOrTx, application: SharedApplication) => Promise<T>,
): Promise<T> {
  return inTransaction(async (tx) =>
    work(tx, await lockApplication(tx, applicationId, { candidateUserId })),
  );
}

/** The candidate can write in the thread from now on, whether or not the team has written. */
export async function openReplies(tx: DbOrTx, applicationId: number, now: Date): Promise<void> {
  await tx
    .update(applications)
    .set({
      repliesOpenedAt: sql`coalesce(${applications.repliesOpenedAt}, ${now})`,
      updatedAt: now,
    })
    .where(eq(applications.id, applicationId));
}

const ORDER: ApplicationStage[] = ['new', 'shortlisted', 'interview', 'offer'];

/** Move the application on because an interview was proposed or an offer made. Never back, and never out of a final stage. */
export async function moveStageForward(
  tx: DbOrTx,
  application: SharedApplication,
  to: 'interview' | 'offer',
  actorUserId: number,
  now: Date,
): Promise<void> {
  const from = ORDER.indexOf(application.stage);
  if (from < 0 || from >= ORDER.indexOf(to)) return;
  await updateStage(tx, application.id, to, now);
  await insertStageEvent(tx, application.id, to, now);
  await recordAudit(
    {
      actorUserId,
      action: 'application.stage_changed',
      subjectType: 'application',
      subjectId: application.id,
      detail: { from: application.stage, to },
    },
    tx,
  );
}

/** Who on the hiring side should hear: this person while they still act for the company, else a teammate who does. */
export async function loadTeamAddress(
  tx: DbOrTx,
  companyId: number,
  preferredUserId: number,
): Promise<string | null> {
  const [row] = await tx
    .select({ email: users.email })
    .from(users)
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.kind, 'hiring'),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(sql`(${users.id} = ${preferredUserId}) DESC`, users.id)
    .limit(1);
  return row?.email ?? null;
}
