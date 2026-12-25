import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { candidateProfiles, resumeFiles, type ParseStatus, type ResumeSource } from './schema';

/**
 * All database access for the profile module, except the private pay table
 * (see ./private-pay.ts). Every read leaves out soft-deleted rows unless it says otherwise.
 */

// ---------------------------------------------------------------------------
// Resume files
// ---------------------------------------------------------------------------

export interface ResumeFileRow {
  id: number;
  userId: number;
  source: ResumeSource;
  storageKey: string;
  textStorageKey: string | null;
  byteSize: number;
  parseStatus: ParseStatus;
  parseError: string | null;
  parsedDraft: unknown;
  confirmedAt: Date | null;
  createdAt: Date;
}

const RESUME_COLUMNS = {
  id: resumeFiles.id,
  userId: resumeFiles.userId,
  source: resumeFiles.source,
  storageKey: resumeFiles.storageKey,
  textStorageKey: resumeFiles.textStorageKey,
  byteSize: resumeFiles.byteSize,
  parseStatus: resumeFiles.parseStatus,
  parseError: resumeFiles.parseError,
  parsedDraft: resumeFiles.parsedDraft,
  confirmedAt: resumeFiles.confirmedAt,
  createdAt: resumeFiles.createdAt,
};

export async function insertResumeFile(
  values: {
    userId: number;
    source: ResumeSource;
    storageKey: string;
    textStorageKey: string | null;
    byteSize: number;
  },
  tx: DbOrTx = getDb(),
): Promise<number> {
  const [row] = await tx.insert(resumeFiles).values(values).returning({ id: resumeFiles.id });
  if (!row) throw new Error('Resume row was not created.');
  return row.id;
}

/** By id alone, for the background job. Callers acting for a person use `getOwnResumeFile`. */
export async function getResumeFile(id: number): Promise<ResumeFileRow | null> {
  const [row] = await getDb()
    .select(RESUME_COLUMNS)
    .from(resumeFiles)
    .where(and(eq(resumeFiles.id, id), isNull(resumeFiles.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function getOwnResumeFile(userId: number, id: number): Promise<ResumeFileRow | null> {
  const [row] = await getDb()
    .select(RESUME_COLUMNS)
    .from(resumeFiles)
    .where(
      and(eq(resumeFiles.id, id), eq(resumeFiles.userId, userId), isNull(resumeFiles.deletedAt)),
    )
    .limit(1);
  return row ?? null;
}

/** The newest resume the candidate has submitted but not yet confirmed. */
export async function getPendingResumeFile(userId: number): Promise<ResumeFileRow | null> {
  const [row] = await getDb()
    .select(RESUME_COLUMNS)
    .from(resumeFiles)
    .where(
      and(
        eq(resumeFiles.userId, userId),
        isNull(resumeFiles.confirmedAt),
        isNull(resumeFiles.deletedAt),
      ),
    )
    .orderBy(desc(resumeFiles.id))
    .limit(1);
  return row ?? null;
}

/** Submissions since a time, including ones since discarded: this is a spending limit. */
export async function countResumeFilesSince(userId: number, since: Date): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(resumeFiles)
    .where(and(eq(resumeFiles.userId, userId), gt(resumeFiles.createdAt, since)));
  return row?.n ?? 0;
}

export async function updateResumeParse(
  id: number,
  values: {
    parseStatus: ParseStatus;
    parseError?: string | null;
    parsedDraft?: unknown;
    textStorageKey?: string;
    parsedAt?: Date;
  },
): Promise<void> {
  await getDb()
    .update(resumeFiles)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(resumeFiles.id, id), isNull(resumeFiles.deletedAt)));
}

/**
 * Soft-delete every unconfirmed resume of a user. Returns the storage keys that held
 * their files, for the caller to remove.
 */
export async function discardPendingResumeFiles(
  userId: number,
  tx: DbOrTx = getDb(),
): Promise<string[]> {
  const now = new Date();
  const rows = await tx
    .update(resumeFiles)
    .set({ deletedAt: now, updatedAt: now, parsedDraft: null })
    .where(
      and(
        eq(resumeFiles.userId, userId),
        isNull(resumeFiles.confirmedAt),
        isNull(resumeFiles.deletedAt),
      ),
    )
    .returning({ storageKey: resumeFiles.storageKey, textStorageKey: resumeFiles.textStorageKey });
  return [
    ...new Set(
      rows.flatMap((row) => [row.storageKey, row.textStorageKey]).filter((key) => key !== null),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Confirmed profile
// ---------------------------------------------------------------------------

export async function hasConfirmedProfile(userId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: candidateProfiles.id })
    .from(candidateProfiles)
    .where(and(eq(candidateProfiles.userId, userId), isNull(candidateProfiles.deletedAt)))
    .limit(1);
  return Boolean(row);
}
