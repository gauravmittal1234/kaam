import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import {
  PREFERENCE_KINDS,
  candidatePreferenceItems,
  candidatePreferences,
  candidateProfiles,
  candidateSkills,
  educationEntries,
  experienceEntries,
  experienceHighlights,
  resumeFiles,
  voiceIntros,
  type ParseStatus,
  type PreferenceKind,
  type ResumeSource,
} from './schema';
import {
  LIMITS,
  type CheckProgress,
  type ConfirmedProfile,
  type Preferences,
  type Provenance,
  type VoiceIntroSummary,
} from './types';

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
    parseStatus?: ParseStatus;
    parsedDraft?: unknown;
    parsedAt?: Date;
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
export async function getPendingResumeFile(
  userId: number,
  tx: DbOrTx = getDb(),
): Promise<ResumeFileRow | null> {
  const [row] = await tx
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

/**
 * One writer at a time per candidate and kind of record, until the transaction ends.
 * Used where a limit is counted and then a row is added: without it, requests arriving
 * together would all count the same total and all get through.
 */
export async function lockForUser(
  tx: DbOrTx,
  scope: 'resume' | 'voice',
  userId: number,
): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:user:${userId}`}, 0))`,
  );
}

/** Submissions since a time, including ones since discarded: this is a spending limit. */
export async function countResumeFilesSince(
  userId: number,
  since: Date,
  tx: DbOrTx = getDb(),
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(resumeFiles)
    .where(and(eq(resumeFiles.userId, userId), gt(resumeFiles.createdAt, since)));
  return row?.n ?? 0;
}

/** False when the resume is gone: discarded, or deleted with the account. */
export async function updateResumeParse(
  id: number,
  values: {
    parseStatus: ParseStatus;
    parseError?: string | null;
    parsedDraft?: unknown;
    textStorageKey?: string;
    parsedAt?: Date;
  },
): Promise<boolean> {
  const result = await getDb()
    .update(resumeFiles)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(resumeFiles.id, id), isNull(resumeFiles.deletedAt)));
  return result.rowCount === 1;
}

/**
 * Keep how far the owner got with checking a draft, beside the draft. False when it is not
 * theirs, or not waiting to be checked any more.
 */
export async function writeCheckProgress(
  userId: number,
  id: number,
  progress: CheckProgress,
): Promise<boolean> {
  const result = await getDb()
    .update(resumeFiles)
    .set({
      parsedDraft: sql`jsonb_set(${resumeFiles.parsedDraft}, '{check}', ${JSON.stringify(progress)}::jsonb)`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(resumeFiles.id, id),
        eq(resumeFiles.userId, userId),
        eq(resumeFiles.parseStatus, 'parsed'),
        isNull(resumeFiles.confirmedAt),
        isNull(resumeFiles.deletedAt),
      ),
    );
  return result.rowCount === 1;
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

/** Every candidate with a confirmed profile, oldest account first. */
export async function loadConfirmedCandidateIds(limit = 10_000): Promise<number[]> {
  const rows = await getDb()
    .select({ userId: candidateProfiles.userId })
    .from(candidateProfiles)
    .where(isNull(candidateProfiles.deletedAt))
    .orderBy(asc(candidateProfiles.userId))
    .limit(limit);
  return rows.map((row) => row.userId);
}

interface ProfileHeader {
  fullName: string;
  headline: string | null;
  location: string | null;
  summary: string | null;
}

export interface ProfileWrite {
  header: ProfileHeader;
  /** When set: the profile is linked to this resume, and the resume is marked confirmed. */
  fromResumeFileId: number | null;
  experience: (Provenance & {
    company: string;
    title: string;
    location: string | null;
    startYear: number | null;
    startMonth: number | null;
    endYear: number | null;
    endMonth: number | null;
    isCurrent: boolean;
    highlights: (Provenance & { text: string })[];
  })[];
  education: (Provenance & {
    institution: string;
    degree: string | null;
    fieldOfStudy: string | null;
    startYear: number | null;
    endYear: number | null;
  })[];
  skills: (Provenance & { name: string })[];
}

export async function loadProfile(
  userId: number,
  tx: DbOrTx = getDb(),
): Promise<ConfirmedProfile | null> {
  const [profile] = await tx
    .select({
      id: candidateProfiles.id,
      fullName: candidateProfiles.fullName,
      headline: candidateProfiles.headline,
      location: candidateProfiles.location,
      summary: candidateProfiles.summary,
      resumeFileId: candidateProfiles.resumeFileId,
      confirmedAt: candidateProfiles.confirmedAt,
      updatedAt: candidateProfiles.updatedAt,
    })
    .from(candidateProfiles)
    .where(and(eq(candidateProfiles.userId, userId), isNull(candidateProfiles.deletedAt)))
    .limit(1);
  if (!profile) return null;

  const [entries, highlights, education, skills] = await Promise.all([
    tx
      .select({
        id: experienceEntries.id,
        company: experienceEntries.companyName,
        title: experienceEntries.title,
        location: experienceEntries.location,
        startYear: experienceEntries.startYear,
        startMonth: experienceEntries.startMonth,
        endYear: experienceEntries.endYear,
        endMonth: experienceEntries.endMonth,
        isCurrent: experienceEntries.isCurrent,
        origin: experienceEntries.origin,
        sourceQuote: experienceEntries.sourceQuote,
      })
      .from(experienceEntries)
      .where(
        and(
          eq(experienceEntries.candidateProfileId, profile.id),
          isNull(experienceEntries.deletedAt),
        ),
      )
      .orderBy(asc(experienceEntries.position), asc(experienceEntries.id))
      .limit(LIMITS.experience),
    tx
      .select({
        id: experienceHighlights.id,
        entryId: experienceHighlights.experienceEntryId,
        text: experienceHighlights.body,
        origin: experienceHighlights.origin,
        sourceQuote: experienceHighlights.sourceQuote,
      })
      .from(experienceHighlights)
      .innerJoin(
        experienceEntries,
        eq(experienceEntries.id, experienceHighlights.experienceEntryId),
      )
      .where(
        and(
          eq(experienceEntries.candidateProfileId, profile.id),
          isNull(experienceEntries.deletedAt),
          isNull(experienceHighlights.deletedAt),
        ),
      )
      .orderBy(asc(experienceHighlights.position), asc(experienceHighlights.id))
      .limit(LIMITS.experience * LIMITS.highlightsPerEntry),
    tx
      .select({
        id: educationEntries.id,
        institution: educationEntries.institution,
        degree: educationEntries.degree,
        fieldOfStudy: educationEntries.fieldOfStudy,
        startYear: educationEntries.startYear,
        endYear: educationEntries.endYear,
        origin: educationEntries.origin,
        sourceQuote: educationEntries.sourceQuote,
      })
      .from(educationEntries)
      .where(
        and(
          eq(educationEntries.candidateProfileId, profile.id),
          isNull(educationEntries.deletedAt),
        ),
      )
      .orderBy(asc(educationEntries.position), asc(educationEntries.id))
      .limit(LIMITS.education),
    tx
      .select({
        id: candidateSkills.id,
        name: candidateSkills.name,
        origin: candidateSkills.origin,
        sourceQuote: candidateSkills.sourceQuote,
      })
      .from(candidateSkills)
      .where(
        and(eq(candidateSkills.candidateProfileId, profile.id), isNull(candidateSkills.deletedAt)),
      )
      .orderBy(asc(candidateSkills.position), asc(candidateSkills.id))
      .limit(LIMITS.skills),
  ]);

  const { id: _profileId, ...header } = profile;
  return {
    userId,
    ...header,
    experience: entries.map((entry) => ({
      ...entry,
      highlights: highlights
        .filter((highlight) => highlight.entryId === entry.id)
        .map(({ entryId: _entryId, ...highlight }) => highlight),
    })),
    education,
    skills,
  };
}

/**
 * Save a confirmed profile in one transaction: the header row is created or updated,
 * the previous experience, education and skills are retired (soft-deleted) and the new
 * ones written. Returns whether the profile is new, and storage keys of discarded
 * resumes for the caller to remove.
 */
export async function writeProfile(
  userId: number,
  write: ProfileWrite,
  now: Date = new Date(),
  /** Write only over the profile saved at this moment. */
  onlyOver?: Date,
): Promise<{ created: boolean; discardedKeys: string[] }> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: candidateProfiles.id, updatedAt: candidateProfiles.updatedAt })
      .from(candidateProfiles)
      .where(and(eq(candidateProfiles.userId, userId), isNull(candidateProfiles.deletedAt)))
      .limit(1)
      .for('update');
    if (onlyOver && existing?.updatedAt.getTime() !== onlyOver.getTime()) {
      throw errors.conflict(
        'Your profile was changed somewhere else. Reload to see it as it is now.',
      );
    }

    if (write.fromResumeFileId !== null) {
      const confirmed = await tx
        .update(resumeFiles)
        .set({ confirmedAt: now, updatedAt: now })
        .where(
          and(
            eq(resumeFiles.id, write.fromResumeFileId),
            eq(resumeFiles.userId, userId),
            eq(resumeFiles.parseStatus, 'parsed'),
            isNull(resumeFiles.confirmedAt),
            isNull(resumeFiles.deletedAt),
          ),
        )
        .returning({ id: resumeFiles.id });
      if (confirmed.length === 0) throw errors.notFound();
    }

    let profileId: number;
    if (existing) {
      profileId = existing.id;
      await tx
        .update(candidateProfiles)
        .set({
          ...write.header,
          ...(write.fromResumeFileId !== null ? { resumeFileId: write.fromResumeFileId } : {}),
          updatedAt: now,
        })
        .where(eq(candidateProfiles.id, profileId));
      const retire = { deletedAt: now, updatedAt: now };
      const oldEntries = tx
        .select({ id: experienceEntries.id })
        .from(experienceEntries)
        .where(eq(experienceEntries.candidateProfileId, profileId));
      await tx
        .update(experienceHighlights)
        .set(retire)
        .where(
          and(
            inArray(experienceHighlights.experienceEntryId, oldEntries),
            isNull(experienceHighlights.deletedAt),
          ),
        );
      await tx
        .update(experienceEntries)
        .set(retire)
        .where(
          and(
            eq(experienceEntries.candidateProfileId, profileId),
            isNull(experienceEntries.deletedAt),
          ),
        );
      await tx
        .update(educationEntries)
        .set(retire)
        .where(
          and(
            eq(educationEntries.candidateProfileId, profileId),
            isNull(educationEntries.deletedAt),
          ),
        );
      await tx
        .update(candidateSkills)
        .set(retire)
        .where(
          and(eq(candidateSkills.candidateProfileId, profileId), isNull(candidateSkills.deletedAt)),
        );
    } else {
      const [row] = await tx
        .insert(candidateProfiles)
        .values({
          userId,
          ...write.header,
          resumeFileId: write.fromResumeFileId,
          confirmedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: candidateProfiles.id });
      if (!row) throw new Error('Profile row was not created.');
      profileId = row.id;
    }

    for (const [position, entry] of write.experience.entries()) {
      const { highlights, company, ...rest } = entry;
      const [row] = await tx
        .insert(experienceEntries)
        .values({ candidateProfileId: profileId, companyName: company, ...rest, position })
        .returning({ id: experienceEntries.id });
      if (!row) throw new Error('Experience row was not created.');
      if (highlights.length > 0) {
        await tx.insert(experienceHighlights).values(
          highlights.map((highlight, index) => ({
            experienceEntryId: row.id,
            body: highlight.text,
            origin: highlight.origin,
            sourceQuote: highlight.sourceQuote,
            position: index,
          })),
        );
      }
    }
    if (write.education.length > 0) {
      await tx.insert(educationEntries).values(
        write.education.map((entry, position) => ({
          candidateProfileId: profileId,
          ...entry,
          position,
        })),
      );
    }
    if (write.skills.length > 0) {
      await tx.insert(candidateSkills).values(
        write.skills.map((skill, position) => ({
          candidateProfileId: profileId,
          ...skill,
          position,
        })),
      );
    }

    // A fresh confirmation settles onboarding: other unconfirmed resumes are dropped.
    const discardedKeys =
      write.fromResumeFileId !== null || !existing
        ? await discardPendingResumeFiles(userId, tx)
        : [];
    return { created: !existing, discardedKeys };
  });
}

// ---------------------------------------------------------------------------
// Preferences (no pay: see ./private-pay.ts)
// ---------------------------------------------------------------------------

const KIND_TO_FIELD = {
  role_title: 'roleTitles',
  location: 'locations',
  industry: 'industries',
  funding_stage: 'fundingStages',
  company_size: 'companySizes',
  engagement: 'engagements',
} as const satisfies Record<PreferenceKind, keyof Preferences>;

export async function loadPreferences(userId: number): Promise<Preferences> {
  const preferences: Preferences = {
    roleTitles: [],
    locations: [],
    isOpenToRemote: false,
    industries: [],
    fundingStages: [],
    companySizes: [],
    engagements: [],
    noticePeriodDays: null,
    isSaved: false,
  };
  const [row] = await getDb()
    .select({
      id: candidatePreferences.id,
      isOpenToRemote: candidatePreferences.isOpenToRemote,
      noticePeriodDays: candidatePreferences.noticePeriodDays,
    })
    .from(candidatePreferences)
    .where(eq(candidatePreferences.userId, userId))
    .limit(1);
  if (!row) return preferences;

  const items = await getDb()
    .select({ kind: candidatePreferenceItems.kind, value: candidatePreferenceItems.value })
    .from(candidatePreferenceItems)
    .where(
      and(
        eq(candidatePreferenceItems.candidatePreferenceId, row.id),
        isNull(candidatePreferenceItems.deletedAt),
      ),
    )
    .orderBy(asc(candidatePreferenceItems.position), asc(candidatePreferenceItems.id))
    .limit(PREFERENCE_KINDS.length * 20);
  for (const item of items) preferences[KIND_TO_FIELD[item.kind]].push(item.value);
  return {
    ...preferences,
    isOpenToRemote: row.isOpenToRemote,
    noticePeriodDays: row.noticePeriodDays,
    isSaved: true,
  };
}

/**
 * Save preferences in one transaction, replacing the earlier choices. `alsoInTx` runs
 * inside the same transaction (used to save the private pay figures alongside).
 */
/** False when nothing was ever saved for them. */
export async function updateNotice(
  tx: DbOrTx,
  userId: number,
  noticePeriodDays: number | null,
): Promise<boolean> {
  const rows = await tx
    .update(candidatePreferences)
    .set({ noticePeriodDays, updatedAt: new Date() })
    .where(eq(candidatePreferences.userId, userId))
    .returning({ id: candidatePreferences.id });
  return rows.length > 0;
}

export async function writePreferences(
  userId: number,
  values: Omit<Preferences, 'isSaved'>,
  alsoInTx: (tx: DbOrTx) => Promise<void>,
): Promise<void> {
  const now = new Date();
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(candidatePreferences)
      .values({
        userId,
        isOpenToRemote: values.isOpenToRemote,
        noticePeriodDays: values.noticePeriodDays,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: candidatePreferences.userId,
        set: {
          isOpenToRemote: values.isOpenToRemote,
          noticePeriodDays: values.noticePeriodDays,
          updatedAt: now,
        },
      })
      .returning({ id: candidatePreferences.id });
    if (!row) throw new Error('Preferences row was not saved.');

    await tx
      .update(candidatePreferenceItems)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(candidatePreferenceItems.candidatePreferenceId, row.id),
          isNull(candidatePreferenceItems.deletedAt),
        ),
      );
    const items = PREFERENCE_KINDS.flatMap((kind) =>
      values[KIND_TO_FIELD[kind]].map((value, position) => ({
        candidatePreferenceId: row.id,
        kind,
        value,
        position,
      })),
    );
    if (items.length > 0) await tx.insert(candidatePreferenceItems).values(items);
    await alsoInTx(tx);
  });
}

// ---------------------------------------------------------------------------
// Voice intro
// ---------------------------------------------------------------------------

const VOICE_COLUMNS = {
  id: voiceIntros.id,
  storageKey: voiceIntros.storageKey,
  contentType: voiceIntros.contentType,
  byteSize: voiceIntros.byteSize,
  durationSeconds: voiceIntros.durationSeconds,
  createdAt: voiceIntros.createdAt,
};

export type VoiceIntroRow = VoiceIntroSummary & { storageKey: string };

/** The candidate's live recording, if any. */
export async function getLiveVoiceIntro(userId: number): Promise<VoiceIntroRow | null> {
  const [row] = await getDb()
    .select(VOICE_COLUMNS)
    .from(voiceIntros)
    .where(and(eq(voiceIntros.userId, userId), isNull(voiceIntros.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function getOwnVoiceIntro(userId: number, id: number): Promise<VoiceIntroRow | null> {
  const [row] = await getDb()
    .select(VOICE_COLUMNS)
    .from(voiceIntros)
    .where(
      and(eq(voiceIntros.id, id), eq(voiceIntros.userId, userId), isNull(voiceIntros.deletedAt)),
    )
    .limit(1);
  return row ?? null;
}

/** Retire the live recording (if any) and, when given, record a new one. Returns retired storage keys. */
export async function replaceVoiceIntro(
  userId: number,
  next: {
    storageKey: string;
    contentType: string;
    byteSize: number;
    durationSeconds: number;
  } | null,
  options: { maxPerDay?: number } = {},
): Promise<{ retiredKeys: string[]; id: number | null } | 'over_daily_limit'> {
  const now = new Date();
  return getDb().transaction(async (tx) => {
    await lockForUser(tx, 'voice', userId);
    if (next && options.maxPerDay !== undefined) {
      const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(voiceIntros)
        .where(
          and(
            eq(voiceIntros.userId, userId),
            gt(voiceIntros.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
          ),
        );
      if ((row?.n ?? 0) >= options.maxPerDay) return 'over_daily_limit' as const;
    }
    const retired = await tx
      .update(voiceIntros)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(voiceIntros.userId, userId), isNull(voiceIntros.deletedAt)))
      .returning({ storageKey: voiceIntros.storageKey });
    let id: number | null = null;
    if (next) {
      const [row] = await tx
        .insert(voiceIntros)
        .values({ userId, ...next, createdAt: now, updatedAt: now })
        .returning({ id: voiceIntros.id });
      if (!row) throw new Error('Voice intro row was not created.');
      id = row.id;
    }
    return { retiredKeys: retired.map((row) => row.storageKey), id };
  });
}
