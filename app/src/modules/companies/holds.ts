import { and, asc, eq, ilike, isNotNull, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, HOLD_REASONS } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import { standingColumns } from './standing';

/**
 * A hold: staff stop a company from acting on Rolish, whoever added it. It overrides the
 * review and does not change it, so lifting the hold gives back exactly what was there.
 *
 * Every check reads the hold itself, so it works from the moment it is saved. The jobs below
 * only tidy up what was already waiting.
 */

/** Cancels follow-ups to the company and tells their candidates. Handled in `@/modules/outreach`. */
export const COMPANY_HELD_OUTREACH_JOB = 'outreach.company_held';
/** Cancels and refunds booked sessions with its insiders. Handled by the module that sells them. */
export const COMPANY_HELD_INSIDERS_JOB = 'insiders.company_held';
/** Tells the people of a company that still waited for review. Handled in `@/modules/hiring`. */
export const COMPANY_HELD_HIRING_JOB = 'hiring.company_held';

const NOT_FOUND = 'That company does not exist.';
const holdSchema = z.object({
  reason: z.enum(HOLD_REASONS, { message: 'Choose a reason.' }),
  by: z.string().trim().min(1).max(60),
});

async function lockHold(tx: DbOrTx, id: number) {
  const [row] = await tx
    .select({
      heldAt: companies.heldAt,
      reason: companies.holdReason,
      createdByUserId: companies.createdByUserId,
      reviewedAt: companies.reviewedAt,
    })
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .limit(1)
    .for('update');
  if (!row) throw errors.notFound(NOT_FOUND);
  return row;
}

async function enqueueHeldJobs(tx: DbOrTx, companyId: number): Promise<void> {
  for (const kind of [
    COMPANY_HELD_OUTREACH_JOB,
    COMPANY_HELD_INSIDERS_JOB,
    COMPANY_HELD_HIRING_JOB,
  ]) {
    await enqueueIn(tx, kind, { companyId });
  }
}

/** Put any company on hold. `by` is a label such as "staff:100". */
export async function holdCompany(
  id: number,
  input: { reason: unknown; by: string },
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const parsed = holdSchema.safeParse(input);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form.');
  const { reason, by } = parsed.data;
  await getDb().transaction(async (tx) => {
    if ((await lockHold(tx, id)).heldAt) throw errors.conflict('That company is already on hold.');
    await tx
      .update(companies)
      .set({ heldAt: now, holdReason: reason, heldBy: by, updatedAt: now })
      .where(eq(companies.id, id));
    await recordAudit(
      { action: 'company.held', subjectType: 'company', subjectId: id, detail: { reason, by } },
      tx,
    );
    await enqueueHeldJobs(tx, id);
  });
}

/**
 * Say no to a company that waits for review, on hold or not. It is a hold like any other, so
 * nothing gets round it; its people are told no instead of "for now", and its roles close.
 */
export async function declineCompany(
  id: number,
  { by }: { by: string },
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  await getDb().transaction(async (tx) => {
    const company = await lockHold(tx, id);
    if (company.reason === 'declined') throw errors.conflict('That company is already declined.');
    if (company.createdByUserId === null || company.reviewedAt !== null) {
      throw errors.conflict('That company does not wait for review. Put it on hold instead.');
    }
    await tx
      .update(companies)
      .set({ heldAt: now, holdReason: 'declined', heldBy: by, updatedAt: now })
      .where(eq(companies.id, id));
    await recordAudit(
      { action: 'company.declined', subjectType: 'company', subjectId: id, detail: { by } },
      tx,
    );
    await enqueueHeldJobs(tx, id);
  });
}

/** End a hold. The company stands as it did before: reviewed, or still to be reviewed. */
export async function liftCompanyHold(
  id: number,
  { by }: { by: string },
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  await getDb().transaction(async (tx) => {
    if (!(await lockHold(tx, id)).heldAt) throw errors.conflict('That company is not on hold.');
    await tx
      .update(companies)
      .set({ heldAt: null, holdReason: null, heldBy: null, updatedAt: now })
      .where(eq(companies.id, id));
    await recordAudit(
      { action: 'company.hold_lifted', subjectType: 'company', subjectId: id, detail: { by } },
      tx,
    );
  });
}

/** For staff only: what is on hold, why, since when and by whom. Oldest first. */
export async function listCompaniesOnHold() {
  return getDb()
    .select({
      id: companies.id,
      name: companies.name,
      heldAt: companies.heldAt,
      reason: companies.holdReason,
      by: companies.heldBy,
    })
    .from(companies)
    .where(and(isNotNull(companies.heldAt), isNull(companies.deletedAt)))
    .orderBy(asc(companies.heldAt), asc(companies.id))
    .limit(500);
}

/** What one candidate named for themselves is theirs, not something for staff to act on. */
const NOT_PRIVATE = eq(companies.isPrivate, false);

/** A name typed by a person, as a pattern: what it holds means itself. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** For staff only: any company, reviewed or not, by a part of its name. The shortest name first. */
export async function findCompaniesByName(text: string) {
  const wanted = text.trim().slice(0, 120);
  if (!wanted) return [];
  return getDb()
    .select({ name: companies.name, ...standingColumns })
    .from(companies)
    .where(and(ilike(companies.name, contains(wanted)), isNull(companies.deletedAt), NOT_PRIVATE))
    .orderBy(sql`length(${companies.name})`, asc(companies.id))
    .limit(25);
}
