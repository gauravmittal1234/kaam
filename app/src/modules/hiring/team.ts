import { and, eq, gt, like, sql } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { revokeSessionsOf } from '@/lib/auth/sessions';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { ROLES_CHANGED_JOB } from '@/modules/roles';
import type { HiringActor } from './access';
import { notifyPerson } from './notify';
import {
  inTransaction,
  insertRemovedPerson,
  liftRemovedPerson,
  loadHiringProfile,
  loadRemovedPeople,
  lockKey,
  lockUser,
} from './queries';
import { removedCompanyPeople } from './schema';
import { assertNotOnHold, lockActorCompany } from './standing';
import { TEAM_REMOVALS_PER_DAY } from './types';
import { endCheck, hashOf } from './verify';

/**
 * A team looks after itself: anybody on it can take a colleague off, who then sees nothing of the
 * company from that moment, and can let them back. Nobody takes themself off here, so there is
 * always somebody left. What staff decided is not the team's to undo.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_THERE = 'That person is not on your team any more.';
/** In `removed_by`: a colleague, and not staff. */
const BY_COLLEAGUE = 'user:';

export async function removeColleague(
  actor: HiringActor,
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (userId === actor.userId) {
    throw errors.validation('To leave the team yourself, use Leave on your Account page.');
  }
  const closed = await inTransaction(async (tx) => {
    // One at a time per company: of two people who take each other off, only the first does.
    await lockKey(tx, `hiring-team:${actor.companyId}`);
    await lockKey(tx, `work-email:user:${userId}`);
    const person = await lockUser(tx, userId);
    assertNotOnHold(await lockActorCompany(tx, actor));
    // The same answer for somebody at another company as for nobody.
    if (
      person?.kind !== 'hiring' ||
      !person.isWorkEmailVerified ||
      person.companyId !== actor.companyId
    ) {
      throw errors.notFound(NOT_THERE);
    }
    const [used] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(removedCompanyPeople)
      .where(
        and(
          eq(removedCompanyPeople.companyId, actor.companyId),
          like(removedCompanyPeople.removedBy, `${BY_COLLEAGUE}%`),
          gt(removedCompanyPeople.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      );
    if ((used?.n ?? 0) >= TEAM_REMOVALS_PER_DAY) {
      throw errors.rateLimited(
        `Your team has taken ${TEAM_REMOVALS_PER_DAY} people off in the last 24 hours, which is the limit. Try again tomorrow.`,
      );
    }
    const email = (await loadHiringProfile(userId, tx))?.workEmail;
    const who = { companyId: actor.companyId, userId };
    const closedRoles = await endCheck(tx, who, now);
    await insertRemovedPerson(
      tx,
      {
        ...who,
        workEmailHash: email ? hashOf(email) : null,
        removedBy: `${BY_COLLEAGUE}${actor.userId}`,
      },
      now,
    );
    await revokeSessionsOf(tx, userId, now);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'hiring.colleague_removed',
        subjectType: 'company',
        subjectId: actor.companyId,
        detail: { userId },
      },
      tx,
    );
    return closedRoles;
  });
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
  await notifyPerson(userId, {
    subject: 'you were taken off your hiring team',
    body: 'A colleague took you off your company’s hiring team. You no longer see its roles, applicants or messages, and you were signed out. If this is a mistake, ask a colleague to let you back on their Team page. Your account is still yours:',
    path: '/hiring/verify',
  });
}

export interface RemovedColleague {
  userId: number;
  name: string;
  removedAt: Date;
}

/** Those a colleague took off and who may be let back. Never the ones staff stopped. */
export async function listRemovedColleagues(actor: HiringActor): Promise<RemovedColleague[]> {
  return (await loadRemovedPeople(actor.companyId))
    .filter(({ by }) => by.startsWith(BY_COLLEAGUE))
    .map(({ userId, name, removedAt }) => ({
      userId,
      name: name ?? 'Name not given',
      removedAt,
    }));
}

/** They can check their work email again. Until they do they are not on the team. */
export async function letColleagueBack(
  actor: HiringActor,
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    await lockKey(tx, `hiring-team:${actor.companyId}`);
    assertNotOnHold(await lockActorCompany(tx, actor));
    const who = { companyId: actor.companyId, userId };
    if (!(await liftRemovedPerson(tx, who, now, BY_COLLEAGUE))) {
      throw errors.notFound('That person was not taken off by your team.');
    }
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'hiring.colleague_let_back',
        subjectType: 'company',
        subjectId: actor.companyId,
        detail: { userId },
      },
      tx,
    );
  });
}
