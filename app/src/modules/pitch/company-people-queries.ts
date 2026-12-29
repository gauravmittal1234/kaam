import { and, eq, gt, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import type { FinderDepartment, FoundPerson } from '@/ports/email-finder';
import { companyPeople, companyPeopleLookups, pitches, pitchRecipients } from './schema';

/**
 * All database access for people found at companies. Every read leaves out whoever is on the
 * do-not-contact list now, whatever was true when they were stored.
 */

export interface CompanyPerson {
  id: number;
  department: FinderDepartment;
  fullName: string;
  position: string;
  email: string;
  provenance: FoundPerson['provenance'];
  sourceUrl: string | null;
  isVerified: boolean;
  confidence: FoundPerson['confidence'];
}

export type PersonToStore = Omit<CompanyPerson, 'id' | 'department'>;

/** An address without its "+tag", as the do-not-contact list compares them. */
const mailbox = (value: SQL | typeof companyPeople.email | typeof pitchRecipients.email) =>
  sql`regexp_replace(lower(${value}), '\\+[^@]*@', '@')`;

const mayBeContacted = sql`NOT EXISTS (
  SELECT 1 FROM do_not_contact_entries d
  WHERE d.deleted_at IS NULL AND (
    (d.kind = 'address' AND ${mailbox(sql`d.value`)} = ${mailbox(companyPeople.email)})
    OR (d.kind = 'domain' AND (
      split_part(${companyPeople.email}, '@', 2) = d.value
      OR right(split_part(${companyPeople.email}, '@', 2), length(d.value) + 1) = '.' || d.value))))`;

export async function loadLookup(
  companyId: number,
  department: FinderDepartment,
  tx: DbOrTx,
): Promise<{ result: 'found' | 'nobody'; lookedUpAt: Date } | null> {
  const [row] = await tx
    .select({ result: companyPeopleLookups.result, lookedUpAt: companyPeopleLookups.lookedUpAt })
    .from(companyPeopleLookups)
    .where(
      and(
        eq(companyPeopleLookups.companyId, companyId),
        eq(companyPeopleLookups.department, department),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** People of these departments who were found after `since` and may be contacted. */
export async function loadCompanyPeople(
  companyId: number,
  departments: FinderDepartment[],
  since: Date,
  tx: DbOrTx = getDb(),
): Promise<CompanyPerson[]> {
  if (departments.length === 0) return [];
  return tx
    .select({
      id: companyPeople.id,
      department: companyPeople.department,
      fullName: companyPeople.fullName,
      position: companyPeople.position,
      email: companyPeople.email,
      provenance: companyPeople.provenance,
      sourceUrl: companyPeople.sourceUrl,
      isVerified: companyPeople.isVerified,
      confidence: companyPeople.confidence,
    })
    .from(companyPeople)
    .where(
      and(
        eq(companyPeople.companyId, companyId),
        inArray(companyPeople.department, departments),
        gt(companyPeople.foundAt, since),
        isNull(companyPeople.deletedAt),
        mayBeContacted,
      ),
    )
    .orderBy(companyPeople.id)
    .limit(100);
}

/** For lists: everybody found at these companies after `since` who may be contacted. */
export async function loadPeopleOfCompanies(
  companyIds: number[],
  since: Date,
): Promise<Map<number, CompanyPerson[]>> {
  const people = new Map<number, CompanyPerson[]>();
  if (companyIds.length === 0) return people;
  const rows = await getDb()
    .select({
      companyId: companyPeople.companyId,
      id: companyPeople.id,
      department: companyPeople.department,
      fullName: companyPeople.fullName,
      position: companyPeople.position,
      email: companyPeople.email,
      provenance: companyPeople.provenance,
      sourceUrl: companyPeople.sourceUrl,
      isVerified: companyPeople.isVerified,
      confidence: companyPeople.confidence,
    })
    .from(companyPeople)
    .where(
      and(
        inArray(companyPeople.companyId, companyIds),
        gt(companyPeople.foundAt, since),
        isNull(companyPeople.deletedAt),
        mayBeContacted,
      ),
    )
    .orderBy(companyPeople.id);
  for (const { companyId, ...person } of rows) {
    people.set(companyId, [...(people.get(companyId) ?? []), person]);
  }
  return people;
}

/** Somebody already found at the company under exactly this name. */
export async function loadPersonByName(
  companyId: number,
  fullName: string,
  since: Date,
): Promise<CompanyPerson | null> {
  const [row] = await getDb()
    .select({
      id: companyPeople.id,
      department: companyPeople.department,
      fullName: companyPeople.fullName,
      position: companyPeople.position,
      email: companyPeople.email,
      provenance: companyPeople.provenance,
      sourceUrl: companyPeople.sourceUrl,
      isVerified: companyPeople.isVerified,
      confidence: companyPeople.confidence,
    })
    .from(companyPeople)
    .where(
      and(
        eq(companyPeople.companyId, companyId),
        sql`lower(${companyPeople.fullName}) = ${fullName.trim().toLowerCase()}`,
        gt(companyPeople.foundAt, since),
        isNull(companyPeople.deletedAt),
        mayBeContacted,
      ),
    )
    .orderBy(companyPeople.id)
    .limit(1);
  return row ?? null;
}

/** Record one search. Whoever it no longer names in this department is not shown any more. */
export async function saveLookup(
  tx: DbOrTx,
  input: {
    companyId: number;
    department: FinderDepartment;
    people: PersonToStore[];
    now: Date;
  },
): Promise<void> {
  const { companyId, department, people, now } = input;
  const found = { result: people.length > 0 ? 'found' : 'nobody', lookedUpAt: now } as const;
  await tx
    .insert(companyPeopleLookups)
    .values({ companyId, department, ...found })
    .onConflictDoUpdate({
      target: [companyPeopleLookups.companyId, companyPeopleLookups.department],
      set: { ...found, updatedAt: now },
    });
  const named = people.map((person) => person.email);
  await tx
    .update(companyPeople)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(companyPeople.companyId, companyId),
        eq(companyPeople.department, department),
        isNull(companyPeople.deletedAt),
        named.length > 0 ? notInArray(companyPeople.email, named) : undefined,
      ),
    );
  for (const person of people) {
    const values = { ...person, department, foundAt: now, updatedAt: now };
    await tx
      .insert(companyPeople)
      .values({ companyId, ...values })
      .onConflictDoUpdate({
        target: [companyPeople.companyId, companyPeople.email],
        targetWhere: isNull(companyPeople.deletedAt),
        set: values,
      });
  }
}

export interface Unwanted {
  kind: 'address' | 'domain';
  value: string;
}

const matches = (
  column: typeof companyPeople.email | typeof pitchRecipients.email,
  { kind, value }: Unwanted,
) =>
  kind === 'address'
    ? sql`${mailbox(column)} = ${mailbox(sql`${value}::text`)}`
    : sql`(split_part(${column}, '@', 2) = ${value}::text
        OR right(split_part(${column}, '@', 2), length(${value}::text) + 1) = '.' || ${value}::text)`;

export async function hideCompanyPeople(unwanted: Unwanted, now: Date): Promise<void> {
  await getDb()
    .update(companyPeople)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(matches(companyPeople.email, unwanted), isNull(companyPeople.deletedAt)));
}

/** For a person who asks: the rows go, hidden ones too. */
export async function eraseCompanyPeople(email: string): Promise<number> {
  const rows = await getDb()
    .delete(companyPeople)
    .where(matches(companyPeople.email, { kind: 'address', value: email }))
    .returning({ id: companyPeople.id });
  return rows.length;
}

/** Pitches not sent yet that hold an address the finder gave, with their owners. */
export async function unsentPitchesWith(
  unwanted: Unwanted,
): Promise<{ pitchId: number; userId: number }[]> {
  return getDb()
    .selectDistinct({ pitchId: pitches.id, userId: pitches.userId })
    .from(pitchRecipients)
    .innerJoin(pitches, eq(pitches.id, pitchRecipients.pitchId))
    .where(
      and(
        eq(pitchRecipients.emailSource, 'finder'),
        matches(pitchRecipients.email, unwanted),
        isNull(pitches.sentAt),
        isNull(pitches.sendLockedAt),
      ),
    )
    .orderBy(pitches.id);
}

/**
 * Take an address the finder gave out of one pitch: the whole person when the finder named
 * them, only the address when the post or the candidate did. Returns how many rows changed.
 */
export async function eraseFoundRecipients(
  tx: DbOrTx,
  pitchId: number,
  unwanted: Unwanted,
  now: Date,
): Promise<number> {
  const theirs = and(
    eq(pitchRecipients.pitchId, pitchId),
    eq(pitchRecipients.emailSource, 'finder'),
    matches(pitchRecipients.email, unwanted),
  );
  const gone = await tx
    .delete(pitchRecipients)
    .where(and(theirs, eq(pitchRecipients.nameSource, 'finder')))
    .returning({ id: pitchRecipients.id });
  const blanked = await tx
    .update(pitchRecipients)
    .set({
      email: null,
      emailSource: null,
      emailConfidence: null,
      isEmailVerified: false,
      emailProvenance: null,
      foundSourceUrl: null,
      approvedSlot: null,
      updatedAt: now,
    })
    .where(theirs)
    .returning({ id: pitchRecipients.id });
  return gone.length + blanked.length;
}

/**
 * Delete what is hidden, or was found before `before`, unless a pitch still uses it. Whoever
 * is on the do-not-contact list goes in any case.
 */
export async function deleteOldPeople(before: Date): Promise<number> {
  const result = await getDb().execute(sql`
    DELETE FROM ${companyPeople}
    WHERE NOT (${mayBeContacted})
      OR ((${companyPeople.deletedAt} IS NOT NULL
          OR ${companyPeople.foundAt} < ${before.toISOString()}::timestamptz)
        AND NOT EXISTS (
          SELECT 1 FROM pitch_recipients r
          JOIN pitches ON pitches.id = r.pitch_id AND pitches.deleted_at IS NULL
          WHERE r.email = ${companyPeople.email} AND r.deleted_at IS NULL))`);
  await getDb().execute(
    sql`DELETE FROM company_people_lookups WHERE looked_up_at < ${before.toISOString()}::timestamptz`,
  );
  return result.rowCount ?? 0;
}
