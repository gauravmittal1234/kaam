import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, roleLocations, roles } from '@/lib/db/schema';
import { COMPANY_IS_REVIEWED } from '@/modules/companies';
import {
  applications,
  postedRoleSkills,
  postedRoles,
  type ApplicationStage,
  type ApplyMethod,
  type WorkMode,
} from './schema';
import { hasWordStarting } from './word-start';

/**
 * Database access for a company's roles as the hiring side sees them. Every read takes
 * the company id from the guard and filters on it.
 */

export async function closeCompanyPostedRoles(
  tx: DbOrTx,
  companyId: number,
  now: Date,
): Promise<number> {
  const rows = await tx
    .update(roles)
    .set({ closedAt: now, updatedAt: now })
    .where(and(eq(roles.companyId, companyId), eq(roles.provider, 'kaam'), isNull(roles.closedAt)))
    .returning({ id: roles.id });
  return rows.length;
}

export interface PostedValues {
  workMode: WorkMode;
  location: string;
  description: string;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  applyMethod: ApplyMethod;
  applyLink: string | null;
  /** Left out: what was chosen before stays. */
  mayBeListed?: boolean;
}

export async function countPostsSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(postedRoles)
    .where(and(eq(postedRoles.postedByUserId, userId), sql`${postedRoles.createdAt} > ${since}`));
  return row?.n ?? 0;
}

async function replaceSkills(tx: DbOrTx, postedRoleId: number, skills: string[], now: Date) {
  await tx
    .update(postedRoleSkills)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(eq(postedRoleSkills.postedRoleId, postedRoleId), isNull(postedRoleSkills.deletedAt)),
    );
  if (skills.length === 0) return;
  await tx
    .insert(postedRoleSkills)
    .values(skills.map((name, position) => ({ postedRoleId, name, position })));
}

/** Keep what the hiring user typed, beside the role candidates read. */
export async function savePosted(
  tx: DbOrTx,
  key: { roleId: number; companyId: number; userId: number },
  values: PostedValues,
  skills: string[],
  now: Date,
): Promise<void> {
  const [existing] = await tx
    .select({ id: postedRoles.id })
    .from(postedRoles)
    .where(and(eq(postedRoles.roleId, key.roleId), eq(postedRoles.companyId, key.companyId)))
    .limit(1);
  let id = existing?.id;
  if (id) {
    await tx
      .update(postedRoles)
      .set({ ...values, updatedAt: now })
      .where(eq(postedRoles.id, id));
  } else {
    const [row] = await tx
      .insert(postedRoles)
      .values({
        roleId: key.roleId,
        companyId: key.companyId,
        postedByUserId: key.userId,
        ...values,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: postedRoles.id });
    id = row?.id;
  }
  if (!id) throw new Error('Posted role row was not created.');
  await replaceSkills(tx, id, skills, now);
}

export async function loadPosted(companyId: number, roleId: number) {
  const [row] = await getDb()
    .select({
      id: postedRoles.id,
      workMode: postedRoles.workMode,
      location: postedRoles.location,
      description: postedRoles.description,
      experienceMinYears: postedRoles.experienceMinYears,
      experienceMaxYears: postedRoles.experienceMaxYears,
      applyMethod: postedRoles.applyMethod,
      applyLink: postedRoles.applyLink,
      mayBeListed: postedRoles.mayBeListed,
    })
    .from(postedRoles)
    .where(and(eq(postedRoles.roleId, roleId), eq(postedRoles.companyId, companyId)))
    .limit(1);
  if (!row) return null;
  const skills = await getDb()
    .select({ name: postedRoleSkills.name })
    .from(postedRoleSkills)
    .where(and(eq(postedRoleSkills.postedRoleId, row.id), isNull(postedRoleSkills.deletedAt)))
    .orderBy(asc(postedRoleSkills.position));
  const { id: _id, ...rest } = row;
  return { ...rest, skills: skills.map((skill) => skill.name) };
}

/** Is this role, posted on Rolish by this company, open right now? */
export async function isPostedRoleOpen(
  tx: DbOrTx,
  companyId: number,
  roleId: number,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(
      and(
        eq(roles.id, roleId),
        eq(roles.companyId, companyId),
        eq(roles.provider, 'kaam'),
        isNull(roles.closedAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** How a posted role is applied to, for the candidate's role screen. Not company-scoped: it is public to candidates. */
export async function loadApplyMethod(
  roleId: number,
): Promise<{ applyMethod: ApplyMethod; companyId: number; workMode: WorkMode } | null> {
  const [row] = await getDb()
    .select({
      applyMethod: postedRoles.applyMethod,
      companyId: postedRoles.companyId,
      workMode: postedRoles.workMode,
    })
    .from(postedRoles)
    .innerJoin(roles, eq(roles.id, postedRoles.roleId))
    .where(and(eq(postedRoles.roleId, roleId), eq(roles.provider, 'kaam')))
    .limit(1);
  return row ?? null;
}

const roleColumns = {
  roleId: roles.id,
  title: roles.title,
  provider: roles.provider,
  descriptionText: roles.descriptionText,
  applyUrl: roles.applyUrl,
  payMin: roles.payMin,
  payMax: roles.payMax,
  payCurrency: roles.payCurrency,
  payInterval: roles.payInterval,
  engagement: roles.engagement,
  contractMonths: roles.contractMonths,
  postedAt: roles.postedAt,
  closedAt: roles.closedAt,
};

export async function loadCompanyRoleRows(companyId: number, roleId?: number) {
  return getDb()
    .select(roleColumns)
    .from(roles)
    .where(
      and(
        eq(roles.companyId, companyId),
        // A job a candidate added is theirs alone.
        isNull(roles.ownerUserId),
        roleId ? eq(roles.id, roleId) : undefined,
      ),
    )
    .orderBy(
      sql`${roles.closedAt} IS NOT NULL`,
      sql`coalesce(${roles.postedAt}, ${roles.firstSeenAt}) DESC`,
      desc(roles.id),
    )
    .limit(roleId ? 1 : 300);
}

/** Roles of one company whose title has a word starting with each of these, open ones first. */
/** Every word in the title or in one of its places. */
export async function findRoles(companyId: number, words: string[], limit: number) {
  const isOpen = sql<boolean>`${roles.closedAt} IS NULL`;
  return getDb()
    .select({
      roleId: roles.id,
      title: roles.title,
      isOpen,
      place: sql<string | null>`(SELECT l.name FROM role_locations l
        WHERE l.role_id = "roles"."id" AND ${or(...words.map((word) => hasWordStarting(sql`l.name`, word)))}
        ORDER BY l.id LIMIT 1)`,
    })
    .from(roles)
    .where(
      and(
        eq(roles.companyId, companyId),
        // A job a candidate added is theirs alone.
        isNull(roles.ownerUserId),
        ...words.map((word) =>
          or(
            hasWordStarting(roles.title, word),
            sql`EXISTS (SELECT 1 FROM role_locations l WHERE l.role_id = "roles"."id"
              AND ${hasWordStarting(sql`l.name`, word)})`,
          ),
        ),
      ),
    )
    .orderBy(
      desc(isOpen),
      sql`coalesce(${roles.postedAt}, ${roles.firstSeenAt}) DESC`,
      desc(roles.id),
    )
    .limit(limit);
}

export async function loadRolePlaces(roleIds: number[]): Promise<Map<number, string[]>> {
  const places = new Map<number, string[]>();
  if (roleIds.length === 0) return places;
  const rows = await getDb()
    .select({ roleId: roleLocations.roleId, name: roleLocations.name })
    .from(roleLocations)
    .where(and(inArray(roleLocations.roleId, roleIds), isNull(roleLocations.deletedAt)))
    .orderBy(asc(roleLocations.roleId), asc(roleLocations.position));
  for (const row of rows) places.set(row.roleId, [...(places.get(row.roleId) ?? []), row.name]);
  return places;
}

/** Applications of one company, counted by role and stage. Real counts only, and none while it is on hold. */
export async function countApplicationsByStage(
  companyId: number,
): Promise<Map<number, Partial<Record<ApplicationStage, number>>>> {
  const rows = await getDb()
    .select({
      roleId: applications.roleId,
      stage: applications.stage,
      n: sql<number>`count(*)::int`,
    })
    .from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(and(eq(applications.companyId, companyId), COMPANY_IS_REVIEWED))
    .groupBy(applications.roleId, applications.stage);
  const byRole = new Map<number, Partial<Record<ApplicationStage, number>>>();
  for (const row of rows) {
    byRole.set(row.roleId, { ...(byRole.get(row.roleId) ?? {}), [row.stage]: row.n });
  }
  return byRole;
}

/**
 * A company's roles with how many ever applied for each, on hold or not. Counts only: nothing
 * about anyone who applied.
 */
export async function loadRoleTotals(companyId: number) {
  return getDb()
    .select({
      roleId: roles.id,
      title: roles.title,
      provider: roles.provider,
      firstSeenAt: roles.firstSeenAt,
      closedAt: roles.closedAt,
      applicants: sql<number>`(SELECT count(*)::int FROM applications a WHERE a.role_id = "roles"."id")`,
    })
    .from(roles)
    .where(and(eq(roles.companyId, companyId), isNull(roles.ownerUserId)))
    .orderBy(sql`${roles.closedAt} IS NOT NULL`, desc(roles.firstSeenAt), desc(roles.id))
    .limit(300);
}

/** How many applied for each role on each of the last `days` days, in India's days, oldest first. */
export async function countArrivalsByDay(
  companyId: number,
  days: number,
  now: Date,
): Promise<Map<number, number[]>> {
  const at = now.toISOString();
  const rows = await getDb()
    .select({
      roleId: applications.roleId,
      ago: sql<number>`((${at}::timestamptz at time zone 'Asia/Kolkata')::date
        - (${applications.createdAt} at time zone 'Asia/Kolkata')::date)::int`,
      n: sql<number>`count(*)::int`,
    })
    .from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(
      and(
        eq(applications.companyId, companyId),
        COMPANY_IS_REVIEWED,
        sql`${applications.createdAt} > ${at}::timestamptz - make_interval(days => ${days}::int)`,
      ),
    )
    .groupBy(applications.roleId, sql`2`);
  const byRole = new Map<number, number[]>();
  for (const { roleId, ago, n } of rows) {
    if (ago < 0 || ago >= days) continue;
    const counts = byRole.get(roleId) ?? Array.from({ length: days }, () => 0);
    counts[days - 1 - ago] = n;
    byRole.set(roleId, counts);
  }
  return byRole;
}
