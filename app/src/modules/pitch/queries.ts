import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { applications, companies, roles } from '@/lib/db/schema';
import { lockCompanyStanding } from '@/modules/companies';
import type { AddressProvenance } from '@/ports/email-finder';
import {
  doNotContactEntries,
  pitchClaims,
  pitchDocumentVersions,
  pitchRecipients,
  pitchRuns,
  pitches,
  type ApprovedSlot,
  type DocAuthor,
  type DocKind,
  type EmailSource,
  type NameSource,
  type RecipientType,
  type RunKind,
  type RunStatus,
  type SizeTier,
} from './schema';
import { mailboxOf, type PitchToAddress } from './limits';
import { uncheckedSchema, type CheckedClaim, type PitchSummary } from './types';

/**
 * All database access for pitches. Reads that serve a person take that person's user id
 * and return nothing for anyone else's pitch. Reads by pitch id alone are for background
 * jobs, which act on a pitch its owner already asked for.
 */

export type PitchRow = typeof pitches.$inferSelect;
export type RunRow = typeof pitchRuns.$inferSelect;
export type RecipientRow = typeof pitchRecipients.$inferSelect;
export type ClaimRow = typeof pitchClaims.$inferSelect;
export interface VersionRow extends Omit<
  typeof pitchDocumentVersions.$inferSelect,
  'uncheckedSentences'
> {
  uncheckedSentences: string[];
}

export function inTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

/** Serialise work on one thing (a user's limits, a recipient address) until the transaction ends. */
export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

// --- pitches -----------------------------------------------------------------

export async function loadOwnPitch(
  userId: number,
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<PitchRow | null> {
  const [row] = await tx
    .select()
    .from(pitches)
    .where(and(eq(pitches.id, pitchId), eq(pitches.userId, userId), isNull(pitches.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * May anything be written to the company of this pitch? Not while Rolish has it on hold, nor
 * before a review, unless the candidate named the company themselves. A hold that starts now waits until the caller's transaction has ended.
 */
export async function mayPitchTo(tx: DbOrTx, pitchId: number): Promise<boolean> {
  const [row] = await tx
    .select({ companyId: pitches.companyId })
    .from(pitches)
    .where(eq(pitches.id, pitchId))
    .limit(1);
  return row ? ((await lockCompanyStanding(tx, row.companyId))?.mayBeWrittenTo ?? false) : false;
}

/** Whether the candidate applied with this pitch through Rolish: the hiring team has its words. */
export async function isAppliedWith(pitchId: number, tx: DbOrTx = getDb()): Promise<boolean> {
  const [row] = await tx
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.pitchId, pitchId), eq(applications.source, 'kaam_apply')))
    .limit(1);
  return row !== undefined;
}

/** When a draft of the pitch was last asked for. Null: nothing is on record. */
export async function lastDraftAskedAt(pitchId: number): Promise<Date | null> {
  const [row] = await getDb()
    .select({ at: pitchRuns.createdAt })
    .from(pitchRuns)
    .where(and(eq(pitchRuns.pitchId, pitchId), inArray(pitchRuns.kind, ['generate', 'prepare'])))
    .orderBy(desc(pitchRuns.id))
    .limit(1);
  return row?.at ?? null;
}

/** Row lock for a change to one of the caller's own pitches. */
export async function lockOwnPitch(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
): Promise<PitchRow | null> {
  const [row] = await tx
    .select()
    .from(pitches)
    .where(and(eq(pitches.id, pitchId), eq(pitches.userId, userId), isNull(pitches.deletedAt)))
    .limit(1)
    .for('update');
  return row ?? null;
}

/** Whether a pitch answers no posting. */
export async function isDirectPitch(pitchId: number): Promise<boolean> {
  return (await loadPitchById(pitchId))?.isDirect ?? false;
}

/** For background jobs only. */
export async function loadPitchById(
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<PitchRow | null> {
  const [row] = await tx
    .select()
    .from(pitches)
    .where(and(eq(pitches.id, pitchId), isNull(pitches.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findPitchForRole(
  userId: number,
  roleId: number,
  tx: DbOrTx = getDb(),
): Promise<PitchRow | null> {
  const [row] = await tx
    .select()
    .from(pitches)
    .where(and(eq(pitches.userId, userId), eq(pitches.roleId, roleId), isNull(pitches.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function insertPitch(
  tx: DbOrTx,
  values: Pick<typeof pitches.$inferInsert, 'userId' | 'roleId' | 'companyId'> &
    Partial<
      Pick<
        typeof pitches.$inferInsert,
        | 'isDirect'
        | 'sizeTier'
        | 'sizeTierSource'
        | 'writer'
        | 'status'
        | 'selfSentOn'
        | 'selfSentVia'
        | 'selfSentStage'
        | 'appliedOn'
        | 'appliedSite'
      >
    >,
): Promise<PitchRow> {
  const [row] = await tx.insert(pitches).values(values).returning();
  return row as PitchRow;
}

export async function updatePitch(
  tx: DbOrTx,
  pitchId: number,
  patch: Partial<
    Omit<PitchRow, 'id' | 'userId' | 'roleId' | 'companyId' | 'isDirect' | 'createdAt'>
  >,
): Promise<void> {
  await tx
    .update(pitches)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(pitches.id, pitchId));
}

export async function listOwnPitches(
  userId: number,
  { where, limit = 200 }: { where?: SQL; limit?: number } = {},
): Promise<PitchSummary[]> {
  const rows = await getDb()
    .select({
      id: pitches.id,
      isDirect: pitches.isDirect,
      roleId: pitches.roleId,
      roleTitle: roles.title,
      companyId: pitches.companyId,
      companyName: companies.name,
      status: pitches.status,
      stage: pitches.stage,
      writer: pitches.writer,
      updatedAt: pitches.updatedAt,
      approvedAt: pitches.approvedAt,
      sentAt: pitches.sentAt,
      selfSentOn: pitches.selfSentOn,
      selfSentVia: pitches.selfSentVia,
      selfSentStage: pitches.selfSentStage,
      appliedOn: pitches.appliedOn,
      appliedSite: pitches.appliedSite,
    })
    .from(pitches)
    .innerJoin(roles, eq(roles.id, pitches.roleId))
    .innerJoin(companies, eq(companies.id, pitches.companyId))
    .where(and(eq(pitches.userId, userId), isNull(pitches.deletedAt), where))
    .orderBy(desc(pitches.updatedAt), desc(pitches.id))
    .limit(limit);
  return rows.map(
    ({
      selfSentOn: on,
      selfSentVia: via,
      selfSentStage: stage,
      appliedOn,
      appliedSite: site,
      ...row
    }) => ({
      ...row,
      selfSent: on && via && stage ? { on, via, stage } : null,
      applied: appliedOn ? { on: appliedOn, site } : null,
    }),
  );
}

/** Enough for years of applications, where a list on a screen stops at 200. */
const SENT_READ = 5000;

/** The caller's pitches that went out, and any of `alsoIds` that are theirs. */
export async function listOwnSentPitches(
  userId: number,
  alsoIds: number[],
): Promise<PitchSummary[]> {
  return listOwnPitches(userId, {
    where: or(
      isNotNull(pitches.sentAt),
      isNotNull(pitches.selfSentOn),
      isNotNull(pitches.appliedOn),
      alsoIds.length > 0 ? inArray(pitches.id, alsoIds) : undefined,
    ),
    limit: SENT_READ,
  });
}

/**
 * The caller's pitch for each of these roles, for "Start pitch" or "Open pitch" on a list. An
 * application without a pitch is none: there is nothing to open, and one can still be written.
 */
export async function loadOwnPitchIdsByRole(
  userId: number,
  roleIds: number[],
): Promise<Map<number, number>> {
  if (roleIds.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: pitches.id, roleId: pitches.roleId })
    .from(pitches)
    .where(
      and(
        eq(pitches.userId, userId),
        inArray(pitches.roleId, roleIds),
        ne(pitches.status, 'applied'),
        isNull(pitches.deletedAt),
      ),
    );
  return new Map(rows.map((row) => [row.roleId, row.id]));
}

export interface AppliedElsewhere {
  pitchId: number;
  on: string;
  site: string | null;
  /** A pitch for the job is written, or being written. */
  hasPitch: boolean;
}

/** The caller's applications for these roles that they made on another site. */
export async function loadAppliedByRole(
  userId: number,
  roleIds: number[],
): Promise<Map<number, AppliedElsewhere>> {
  if (roleIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      id: pitches.id,
      roleId: pitches.roleId,
      on: pitches.appliedOn,
      site: pitches.appliedSite,
      status: pitches.status,
    })
    .from(pitches)
    .where(
      and(
        eq(pitches.userId, userId),
        inArray(pitches.roleId, roleIds),
        isNotNull(pitches.appliedOn),
        isNull(pitches.deletedAt),
      ),
    );
  return new Map(
    rows.flatMap(({ id, roleId, on, site, status }) =>
      on ? [[roleId, { pitchId: id, on, site, hasPitch: status !== 'applied' }] as const] : [],
    ),
  );
}

// --- runs --------------------------------------------------------------------

export async function insertRun(
  tx: DbOrTx,
  values: { pitchId: number; userId: number; kind: RunKind; createdAt: Date },
): Promise<number> {
  const [row] = await tx
    .insert(pitchRuns)
    .values({ ...values, updatedAt: values.createdAt })
    .returning({ id: pitchRuns.id });
  return (row as { id: number }).id;
}

export async function loadRun(runId: number): Promise<RunRow | null> {
  const [row] = await getDb().select().from(pitchRuns).where(eq(pitchRuns.id, runId)).limit(1);
  return row ?? null;
}

export async function updateRun(
  tx: DbOrTx,
  runId: number,
  patch: { status: RunStatus; finishedAt?: Date; error?: string | null },
): Promise<void> {
  await tx
    .update(pitchRuns)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(pitchRuns.id, runId));
}

export async function countRunsSince(
  tx: DbOrTx,
  userId: number,
  kinds: RunKind[],
  since: Date,
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(pitchRuns)
    .where(
      and(
        eq(pitchRuns.userId, userId),
        inArray(pitchRuns.kind, kinds),
        gt(pitchRuns.createdAt, since),
      ),
    );
  return row?.n ?? 0;
}

// --- document versions -----------------------------------------------------------

const asVersion = (row: typeof pitchDocumentVersions.$inferSelect): VersionRow => ({
  ...row,
  uncheckedSentences: uncheckedSchema.parse(row.uncheckedSentences),
});

/** Every version of every document of a pitch, oldest first. */
export async function loadVersions(pitchId: number, tx: DbOrTx = getDb()): Promise<VersionRow[]> {
  const rows = await tx
    .select()
    .from(pitchDocumentVersions)
    .where(eq(pitchDocumentVersions.pitchId, pitchId))
    .orderBy(pitchDocumentVersions.kind, pitchDocumentVersions.versionNo);
  return rows.map(asVersion);
}

export function currentVersions(versions: VersionRow[]): Partial<Record<DocKind, VersionRow>> {
  const current: Partial<Record<DocKind, VersionRow>> = {};
  for (const version of versions) {
    const held = current[version.kind];
    if (!held || version.versionNo > held.versionNo) current[version.kind] = version;
  }
  return current;
}

export async function insertVersion(
  tx: DbOrTx,
  values: {
    pitchId: number;
    kind: DocKind;
    versionNo: number;
    author: DocAuthor;
    restoredFromVersion?: number | null;
    title: string | null;
    body: string;
    uncheckedSentences: string[];
    checkedAt: Date | null;
    createdAt: Date;
  },
): Promise<number> {
  const [row] = await tx
    .insert(pitchDocumentVersions)
    .values({ ...values, updatedAt: values.createdAt })
    .returning({ id: pitchDocumentVersions.id });
  return (row as { id: number }).id;
}

/** Only for the greeting, which the program writes: no checked sentence changes. */
export async function updateVersionBody(
  tx: DbOrTx,
  versionId: number,
  body: string,
  now: Date,
): Promise<void> {
  await tx
    .update(pitchDocumentVersions)
    .set({ body, updatedAt: now })
    .where(eq(pitchDocumentVersions.id, versionId));
}

export async function markVersionChecked(
  tx: DbOrTx,
  versionId: number,
  uncheckedSentences: string[],
  now: Date,
): Promise<void> {
  await tx
    .update(pitchDocumentVersions)
    .set({ uncheckedSentences, checkedAt: now, updatedAt: now })
    .where(eq(pitchDocumentVersions.id, versionId));
}

// --- claims ------------------------------------------------------------------

export async function loadClaims(versionIds: number[], tx: DbOrTx = getDb()): Promise<ClaimRow[]> {
  if (versionIds.length === 0) return [];
  return tx
    .select()
    .from(pitchClaims)
    .where(and(inArray(pitchClaims.documentVersionId, versionIds), isNull(pitchClaims.deletedAt)))
    .orderBy(pitchClaims.id);
}

export async function insertClaims(
  tx: DbOrTx,
  pitchId: number,
  documentVersionId: number,
  claims: Omit<CheckedClaim, 'doc'>[],
  now: Date,
): Promise<void> {
  if (claims.length === 0) return;
  await tx.insert(pitchClaims).values(
    claims.map((claim) => ({
      pitchId,
      documentVersionId,
      sentence: claim.sentence,
      claim: claim.claim,
      sourceKind: claim.sourceKind,
      sourceLabel: claim.sourceLabel?.slice(0, 200) ?? null,
      sourceUrl: claim.sourceUrl,
      sourceFetchedAt: claim.sourceFetchedAt,
      quote: claim.quote,
      status: claim.status,
      checkedBy: claim.checkedBy ?? 'ai',
      createdAt: now,
      updatedAt: now,
    })),
  );
}

/** A re-check replaces a version's claims. The old ones are kept, marked as replaced. */
export async function retireClaims(tx: DbOrTx, versionIds: number[], now: Date): Promise<void> {
  if (versionIds.length === 0) return;
  await tx
    .update(pitchClaims)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(inArray(pitchClaims.documentVersionId, versionIds), isNull(pitchClaims.deletedAt)));
}

// --- recipients ----------------------------------------------------------------

export async function loadRecipients(
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<RecipientRow[]> {
  return tx
    .select()
    .from(pitchRecipients)
    .where(and(eq(pitchRecipients.pitchId, pitchId), isNull(pitchRecipients.deletedAt)))
    .orderBy(pitchRecipients.id);
}

export interface NewRecipient {
  type: RecipientType;
  fullName: string | null;
  email: string | null;
  nameSource: NameSource | null;
  emailSource: EmailSource | null;
  emailConfidence?: 'high' | 'medium' | 'low' | null;
  isEmailVerified?: boolean;
  /** Why the email finder's person was chosen. Set only with `nameSource: 'finder'`. */
  foundReason?: string | null;
  emailProvenance?: AddressProvenance | null;
  foundSourceUrl?: string | null;
}

/** Put a recipient in its type's place; whoever held that place is kept, marked as replaced. */
export async function replaceRecipient(
  tx: DbOrTx,
  pitchId: number,
  recipient: NewRecipient,
  now: Date,
): Promise<number> {
  await tx
    .update(pitchRecipients)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(pitchRecipients.pitchId, pitchId),
        eq(pitchRecipients.type, recipient.type),
        isNull(pitchRecipients.deletedAt),
      ),
    );
  const [row] = await tx
    .insert(pitchRecipients)
    .values({ pitchId, ...recipient, createdAt: now, updatedAt: now })
    .returning({ id: pitchRecipients.id });
  return (row as { id: number }).id;
}

export async function retireRecipient(
  tx: DbOrTx,
  pitchId: number,
  recipientId: number,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .update(pitchRecipients)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(pitchRecipients.id, recipientId),
        eq(pitchRecipients.pitchId, pitchId),
        isNull(pitchRecipients.deletedAt),
      ),
    )
    .returning({ id: pitchRecipients.id });
  return rows.length > 0;
}

/** The first email goes to this one, and to no other first. */
export async function putFirst(
  tx: DbOrTx,
  pitchId: number,
  recipientId: number,
  now: Date,
): Promise<void> {
  await tx
    .update(pitchRecipients)
    .set({ isPutFirst: sql`${pitchRecipients.id} = ${recipientId}`, updatedAt: now })
    .where(and(eq(pitchRecipients.pitchId, pitchId), isNull(pitchRecipients.deletedAt)));
}

export async function setApprovedSlots(
  tx: DbOrTx,
  pitchId: number,
  slots: { recipientId: number; slot: ApprovedSlot }[],
  now: Date,
): Promise<void> {
  await clearApprovedSlots(tx, pitchId, now);
  for (const { recipientId, slot } of slots) {
    await tx
      .update(pitchRecipients)
      .set({ approvedSlot: slot, updatedAt: now })
      .where(and(eq(pitchRecipients.id, recipientId), eq(pitchRecipients.pitchId, pitchId)));
  }
}

export async function clearApprovedSlots(tx: DbOrTx, pitchId: number, now: Date): Promise<void> {
  await tx
    .update(pitchRecipients)
    .set({ approvedSlot: null, updatedAt: now })
    .where(and(eq(pitchRecipients.pitchId, pitchId), isNotNull(pitchRecipients.approvedSlot)));
}

/**
 * The pitches whose first email went to this address since then, or is with a mailbox now, as
 * To or as copy, from every candidate. `notYet` decides what they mean.
 */
export async function loadPitchesTo(
  tx: DbOrTx,
  email: string,
  since: Date,
  exceptPitchId: number,
): Promise<PitchToAddress[]> {
  const rows = await tx
    .select({
      userId: pitches.userId,
      pitchId: pitches.id,
      at: sql<Date>`COALESCE(${pitches.sentAt}, ${pitches.sendLockedAt})`,
    })
    .from(pitchRecipients)
    .innerJoin(pitches, eq(pitches.id, pitchRecipients.pitchId))
    .where(
      and(
        sql`regexp_replace(${pitchRecipients.email}, '\\+[^@]*@', '@') = ${mailboxOf(email)}`,
        isNull(pitchRecipients.deletedAt),
        inArray(pitchRecipients.approvedSlot, ['to', 'cc']),
        ne(pitches.id, exceptPitchId),
        isNull(pitches.deletedAt),
        or(gt(pitches.sentAt, since), gt(pitches.sendLockedAt, since)),
      ),
    );
  return rows.map((row) => ({ ...row, at: new Date(row.at) }));
}

/** How many people without a typed address this person named since: each may cost a paid search. */
export async function countNamedWithoutAddress(userId: number, since: Date): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(pitchRecipients)
    .innerJoin(pitches, eq(pitches.id, pitchRecipients.pitchId))
    .where(
      and(
        eq(pitches.userId, userId),
        eq(pitchRecipients.nameSource, 'candidate'),
        sql`${pitchRecipients.emailSource} IS DISTINCT FROM 'candidate'`,
        gt(pitchRecipients.createdAt, since),
      ),
    );
  return row?.n ?? 0;
}

// --- do not contact --------------------------------------------------------------

/** The live entries that cover this address: the address itself, its domain or a parent domain. */
export async function findDoNotContact(
  email: string,
  tx: DbOrTx = getDb(),
): Promise<{ kind: 'address' | 'domain'; value: string } | null> {
  // Compared without any "+tag": one mailbox, however it is written.
  const address = email
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*@/, '@');
  const host = address.slice(address.lastIndexOf('@') + 1);
  const labels = host.split('.');
  const domains = labels.slice(0, -1).map((_label, index) => labels.slice(index).join('.'));
  const [row] = await tx
    .select({ kind: doNotContactEntries.kind, value: doNotContactEntries.value })
    .from(doNotContactEntries)
    .where(
      and(
        isNull(doNotContactEntries.deletedAt),
        sql`((${doNotContactEntries.kind} = 'address' AND regexp_replace(${doNotContactEntries.value}, '\\+[^@]*@', '@') = ${address})
          OR (${doNotContactEntries.kind} = 'domain' AND ${inArray(doNotContactEntries.value, domains.length > 0 ? domains : [host])}))`,
      ),
    )
    .limit(1);
  return row ?? null;
}

/** For lists: which of these addresses are on the list, by the same rule as `findDoNotContact`. */
export async function loadUnwantedAmong(emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const { rows } = await getDb().execute<{ email: string }>(sql`
    SELECT e.email FROM unnest(${sql.param([...new Set(emails)])}::text[]) AS e(email)
    WHERE EXISTS (
      SELECT 1 FROM ${doNotContactEntries} d
      WHERE d.deleted_at IS NULL AND (
        (d.kind = 'address' AND regexp_replace(d.value, '\\+[^@]*@', '@')
          = regexp_replace(lower(e.email), '\\+[^@]*@', '@'))
        OR (d.kind = 'domain' AND ('.' || split_part(lower(e.email), '@', 2)) LIKE ('%.' || d.value))))`);
  return new Set(rows.map((row) => row.email));
}

/** The people on the caller's own pitches for these roles, with the size each was planned for. */
export async function loadRecipientsByRole(
  userId: number,
  roleIds: number[],
): Promise<Map<number, { pitchId: number; sizeTier: SizeTier | null; people: OwnRecipient[] }>> {
  if (roleIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      pitchId: pitches.id,
      roleId: pitches.roleId,
      sizeTier: pitches.sizeTier,
      id: pitchRecipients.id,
      type: pitchRecipients.type,
      fullName: pitchRecipients.fullName,
      email: pitchRecipients.email,
      isPutFirst: pitchRecipients.isPutFirst,
    })
    .from(pitches)
    .leftJoin(
      pitchRecipients,
      and(eq(pitchRecipients.pitchId, pitches.id), isNull(pitchRecipients.deletedAt)),
    )
    .where(
      and(
        eq(pitches.userId, userId),
        inArray(pitches.roleId, roleIds),
        isNull(pitches.deletedAt),
        // Until it is drafted nobody has been looked for.
        inArray(pitches.status, ['needs_review', 'approved']),
      ),
    )
    .orderBy(pitchRecipients.id);
  const byRole = new Map<
    number,
    { pitchId: number; sizeTier: SizeTier | null; people: OwnRecipient[] }
  >();
  for (const { roleId, pitchId, sizeTier, id, type, fullName, email, isPutFirst } of rows) {
    const own = byRole.get(roleId) ?? { pitchId, sizeTier, people: [] };
    if (id !== null && type !== null) {
      own.people.push({ id, type, fullName, email, isPutFirst: isPutFirst ?? false });
    }
    byRole.set(roleId, own);
  }
  return byRole;
}

export type OwnRecipient = Pick<RecipientRow, 'id' | 'type' | 'fullName' | 'email' | 'isPutFirst'>;

export async function upsertDoNotContact(
  entry: { kind: 'address' | 'domain'; value: string; reason: string },
  now: Date,
): Promise<void> {
  await getDb()
    .insert(doNotContactEntries)
    .values({ ...entry, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
}

/** Every job this person has begun a pitch for, also one they discarded. */
export async function loadPitchedJobs(
  userId: number,
): Promise<{ roleId: number; companyId: number; title: string }[]> {
  return getDb()
    .select({ roleId: pitches.roleId, companyId: pitches.companyId, title: roles.title })
    .from(pitches)
    .innerJoin(roles, eq(roles.id, pitches.roleId))
    .where(eq(pitches.userId, userId));
}
