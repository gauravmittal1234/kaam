import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb, type DbOrTx } from '@/lib/db';
import {
  applicationScorecards,
  applicationScores,
  applications,
  roleCriteria,
  roles,
  users,
} from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import type { HiringActor } from './access';
import { refusedBecause } from './question-rules';
import {
  CRITERION_LIMIT,
  EVIDENCE_LIMIT,
  EVIDENCE_SHORTEST,
  FEWEST_CRITERIA,
  HINT_LIMIT,
  MOST_CRITERIA,
} from './scorecard-rules';
import { mayReadApplicants } from './standing';
import { withCompanyApplication, withReviewedCompany } from './together';

/**
 * What a team looks for in a role, and what each interviewer saw of it. Everyone scores on their
 * own first: until a person has handed in their own card, they are told how many others have, and
 * nothing of what those say. Nobody is scored by a machine, and nothing here adds up to a mark or
 * an order of people. The candidate is never shown any of it.
 */

export interface Criterion {
  id: number;
  name: string;
  hint: string | null;
}
const ROLE_NOT_FOUND = 'That role was not found.';

const tidy = (value: string) => value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
const criteriaSchema = z
  .array(
    z.object({
      name: z
        .string()
        .transform(tidy)
        .pipe(
          z
            .string()
            .min(3, 'Name each thing you look for.')
            .max(CRITERION_LIMIT, `Keep each name under ${CRITERION_LIMIT} characters.`),
        ),
      hint: z
        .string()
        .default('')
        .transform(tidy)
        .pipe(z.string().max(HINT_LIMIT, `Keep each line under ${HINT_LIMIT} characters.`)),
    }),
  )
  .min(FEWEST_CRITERIA, `Agree on at least ${FEWEST_CRITERIA} things to look for.`)
  .max(MOST_CRITERIA, `Agree on at most ${MOST_CRITERIA}: more than that and nobody scores well.`)
  .superRefine((criteria, context) => {
    const names = criteria.map(({ name }) => name.toLowerCase());
    if (new Set(names).size < names.length) {
      context.addIssue({ code: 'custom', message: 'Two of them have the same name.' });
    }
    for (const { name, hint } of criteria) {
      const why = refusedBecause(name) ?? (hint ? refusedBecause(hint) : null);
      if (why) {
        context.addIssue({
          code: 'custom',
          message: `“${name}”: ${why.replace('ask about', 'score')}`,
        });
      }
    }
  });

const criterionColumns = { id: roleCriteria.id, name: roleCriteria.name, hint: roleCriteria.hint };

async function loadCriteria(
  companyId: number,
  roleId: number,
  tx: DbOrTx = getDb(),
): Promise<Criterion[]> {
  return tx
    .select(criterionColumns)
    .from(roleCriteria)
    .innerJoin(roles, eq(roles.id, roleCriteria.roleId))
    .where(
      and(
        eq(roleCriteria.roleId, roleId),
        eq(roles.companyId, companyId),
        isNull(roles.ownerUserId),
        isNull(roleCriteria.deletedAt),
      ),
    )
    .orderBy(asc(roleCriteria.position));
}

const SUBMITTED_FOR_ROLE = (roleId: number) => sql<number>`(SELECT count(*)::int
  FROM application_scorecards s JOIN applications a ON a.id = s.application_id
  WHERE a.role_id = ${roleId} AND s.submitted_at IS NOT NULL)`;

export interface RoleCriteria {
  criteria: Criterion[];
  /** Somebody has scored with them: they stand, so that every card means the same. */
  isLocked: boolean;
}

export async function getRoleCriteria(actor: HiringActor, roleId: number): Promise<RoleCriteria> {
  const criteria = await loadCriteria(actor.companyId, roleId);
  if (criteria.length === 0) return { criteria, isLocked: false };
  const { rows } = await getDb().execute<{ n: number }>(
    sql`SELECT ${SUBMITTED_FOR_ROLE(roleId)} AS n`,
  );
  return { criteria, isLocked: (rows[0]?.n ?? 0) > 0 };
}

export async function setRoleCriteria(
  actor: HiringActor,
  roleId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = criteriaSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check what you typed.');
  }
  await withReviewedCompany(actor, async (tx) => {
    const [role] = await tx
      .select({ id: roles.id, scored: SUBMITTED_FOR_ROLE(roleId) })
      .from(roles)
      .where(
        and(eq(roles.id, roleId), eq(roles.companyId, actor.companyId), isNull(roles.ownerUserId)),
      )
      .limit(1)
      .for('update');
    if (!role) throw errors.notFound(ROLE_NOT_FOUND);
    if (role.scored > 0) {
      throw errors.conflict(
        'Somebody has already scored with these. They stay as they are, so that every card means the same.',
      );
    }
    const before = await loadCriteria(actor.companyId, roleId, tx);
    // A draft may already point at one of these: the same name stays the same thing.
    await tx
      .update(roleCriteria)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(roleCriteria.roleId, roleId), isNull(roleCriteria.deletedAt)));
    for (const [position, { name, hint }] of parsed.data.entries()) {
      const old = before.find((each) => each.name.toLowerCase() === name.toLowerCase());
      if (old) {
        await tx
          .update(roleCriteria)
          .set({ position, name, hint: hint || null, deletedAt: null, updatedAt: now })
          .where(eq(roleCriteria.id, old.id));
      } else {
        await tx
          .insert(roleCriteria)
          .values({ roleId, position, name, hint: hint || null, createdAt: now, updatedAt: now });
      }
    }
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'role.criteria_set',
        subjectType: 'role',
        subjectId: roleId,
        detail: { count: parsed.data.length },
      },
      tx,
    );
  });
}

// --- cards -------------------------------------------------------------------------------------

export interface CardScore {
  criterionId: number;
  score: number | null;
  evidence: string;
}
export interface Scorecard {
  authorName: string;
  isYou: boolean;
  submittedAt: Date | null;
  scores: CardScore[];
}
export interface ScorecardDesk {
  criteria: Criterion[];
  /** The caller's own, a draft or handed in. Null: not begun. */
  own: Scorecard | null;
  /** How many others have handed in theirs. Never who, before the caller's own is in. */
  othersIn: number;
  /** What the others saw. Empty until the caller's own card is in. */
  others: Scorecard[];
}

/** One desk per application of this company, for the ones asked for. */
async function loadDesks(
  actor: HiringActor,
  applicationIds: number[],
): Promise<Map<number, Omit<ScorecardDesk, 'criteria'>>> {
  const desks = new Map<number, Omit<ScorecardDesk, 'criteria'>>();
  if (applicationIds.length === 0) return desks;
  const cards = await getDb()
    .select({
      id: applicationScorecards.id,
      applicationId: applicationScorecards.applicationId,
      authorUserId: applicationScorecards.authorUserId,
      authorName: users.displayName,
      submittedAt: applicationScorecards.submittedAt,
    })
    .from(applicationScorecards)
    .innerJoin(applications, eq(applications.id, applicationScorecards.applicationId))
    .innerJoin(users, eq(users.id, applicationScorecards.authorUserId))
    .where(
      and(
        eq(applications.companyId, actor.companyId),
        inArray(applicationScorecards.applicationId, applicationIds),
      ),
    )
    .orderBy(asc(applicationScorecards.submittedAt), asc(applicationScorecards.id));
  /** The rule of this file, once: whose words the caller may read. */
  const mayRead = cards.filter(
    (card) =>
      card.authorUserId === actor.userId ||
      (card.submittedAt !== null &&
        cards.some(
          (own) =>
            own.applicationId === card.applicationId &&
            own.authorUserId === actor.userId &&
            own.submittedAt !== null,
        )),
  );
  const scores =
    mayRead.length === 0
      ? []
      : await getDb()
          .select({
            scorecardId: applicationScores.scorecardId,
            criterionId: applicationScores.roleCriterionId,
            score: applicationScores.score,
            evidence: applicationScores.evidence,
          })
          .from(applicationScores)
          .where(
            inArray(
              applicationScores.scorecardId,
              mayRead.map((card) => card.id),
            ),
          );
  const view = (card: (typeof cards)[number]): Scorecard => ({
    authorName: card.authorName ?? 'Someone who has left',
    isYou: card.authorUserId === actor.userId,
    submittedAt: card.submittedAt,
    scores: scores
      .filter((score) => score.scorecardId === card.id)
      .map(({ criterionId, score, evidence }) => ({ criterionId, score, evidence })),
  });
  for (const applicationId of applicationIds) {
    const here = cards.filter((card) => card.applicationId === applicationId);
    const own = here.find((card) => card.authorUserId === actor.userId);
    desks.set(applicationId, {
      own: own ? view(own) : null,
      othersIn: here.filter((card) => card !== own && card.submittedAt !== null).length,
      others: mayRead
        .filter((card) => card.applicationId === applicationId && card !== own)
        .map(view),
    });
  }
  return desks;
}

/** What the caller may see of the scoring of one application of their company. */
export async function getScorecards(
  actor: HiringActor,
  application: { applicationId: number; roleId: number },
): Promise<ScorecardDesk> {
  const empty: ScorecardDesk = { criteria: [], own: null, othersIn: 0, others: [] };
  if (!(await mayReadApplicants(actor))) return empty;
  const [criteria, desks] = await Promise.all([
    loadCriteria(actor.companyId, application.roleId),
    loadDesks(actor, [application.applicationId]),
  ]);
  return { ...empty, ...desks.get(application.applicationId), criteria };
}

/** The same for a few applications at once, to put side by side. */
export async function listScorecards(
  actor: HiringActor,
  applicationIds: number[],
): Promise<Map<number, Omit<ScorecardDesk, 'criteria'>>> {
  return (await mayReadApplicants(actor)) ? loadDesks(actor, applicationIds) : new Map();
}

const cardSchema = z
  .array(
    z.object({
      criterionId: z.number().int().positive().max(2_147_483_647),
      score: z.number().int().min(1).max(4).nullable(),
      evidence: z
        .string()
        .transform((value) =>
          value
            .replace(/\r\n?/g, '\n')
            .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
            .trim(),
        )
        .pipe(z.string().max(EVIDENCE_LIMIT, `Keep each note under ${EVIDENCE_LIMIT} characters.`)),
    }),
  )
  .max(MOST_CRITERIA);

/**
 * Keep the caller's own card, or hand it in. Handed in, it stands: they can then read the others',
 * so a change after that would no longer be their own view.
 */
export async function saveScorecard(
  actor: HiringActor,
  applicationId: number,
  input: unknown,
  { isDone, now = new Date() }: { isDone: boolean; now?: Date },
): Promise<void> {
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check your scores.');
  }
  await withCompanyApplication(actor, applicationId, async (tx, application) => {
    const [row] = await tx
      .select({ roleId: applications.roleId })
      .from(applications)
      .where(eq(applications.id, application.id))
      .limit(1);
    // The same lock as setting what to look for: the two cannot pass each other.
    await tx
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.id, row?.roleId ?? 0))
      .for('update');
    const criteria = await loadCriteria(actor.companyId, row?.roleId ?? 0, tx);
    if (criteria.length === 0) {
      throw errors.conflict('Agree first on what you look for in this role.');
    }
    if (parsed.data.some((each) => !criteria.some(({ id }) => id === each.criterionId))) {
      throw errors.conflict('What you look for in this role was changed. Reload the page.');
    }
    if (isDone) assertComplete(criteria, parsed.data);
    const [old] = await tx
      .select({ id: applicationScorecards.id, submittedAt: applicationScorecards.submittedAt })
      .from(applicationScorecards)
      .where(
        and(
          eq(applicationScorecards.applicationId, application.id),
          eq(applicationScorecards.authorUserId, actor.userId),
        ),
      )
      .limit(1);
    if (old?.submittedAt) throw errors.conflict('You have handed in this card. It stands.');
    const values = { submittedAt: isDone ? now : null, updatedAt: now };
    const [card] = old
      ? await tx
          .update(applicationScorecards)
          .set(values)
          .where(eq(applicationScorecards.id, old.id))
          .returning({ id: applicationScorecards.id })
      : await tx
          .insert(applicationScorecards)
          .values({
            applicationId: application.id,
            authorUserId: actor.userId,
            ...values,
            createdAt: now,
          })
          .returning({ id: applicationScorecards.id });
    if (!card) throw new Error('Scorecard row was not saved.');
    await tx.delete(applicationScores).where(eq(applicationScores.scorecardId, card.id));
    if (parsed.data.length > 0) {
      await tx.insert(applicationScores).values(
        parsed.data.map(({ criterionId, score, evidence }) => ({
          scorecardId: card.id,
          roleCriterionId: criterionId,
          score,
          evidence,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }
    if (isDone) {
      await recordAudit(
        {
          actorUserId: actor.userId,
          action: 'application.scored',
          subjectType: 'application',
          subjectId: application.id,
        },
        tx,
      );
    }
  });
}

/** A score without what it rests on is an opinion; a gap has to be meant. */
function assertComplete(criteria: Criterion[], scores: CardScore[]): void {
  const byId = new Map(scores.map((each) => [each.criterionId, each]));
  if (criteria.every(({ id }) => (byId.get(id)?.score ?? null) === null)) {
    throw errors.validation('Score at least one thing before you hand it in.');
  }
  for (const { id, name } of criteria) {
    const given = byId.get(id);
    if (given && given.score !== null && given.evidence.length < EVIDENCE_SHORTEST) {
      throw errors.validation(`Say what you saw or heard for “${name}”.`);
    }
  }
}

/** How many cards are in for each application of a role, for its list. */
export async function countScorecards(
  actor: HiringActor,
  roleId: number,
): Promise<Map<number, number>> {
  const rows = await getDb()
    .select({ applicationId: applications.id, n: sql<number>`count(*)::int` })
    .from(applicationScorecards)
    .innerJoin(applications, eq(applications.id, applicationScorecards.applicationId))
    .where(
      and(
        eq(applications.companyId, actor.companyId),
        eq(applications.roleId, roleId),
        isNotNull(applicationScorecards.submittedAt),
      ),
    )
    .groupBy(applications.id);
  return new Map(rows.map((row) => [row.applicationId, row.n]));
}
