import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { RestoreFailure } from './runner-contract';

/** The only file that names the table about the resume on a person's own profile on Naukri. */

export type ResumeMode = 'update' | 'leave';
export interface ProfileResume {
  mode: ResumeMode | null;
  chosenAt: Date | null;
  usualKind: 'rolish' | 'file' | null;
  usualKey: string | null;
  usualName: string | null;
  /** Since when a job's resume is, or may be, there, and for which application. */
  jobSince: Date | null;
  taskId: number | null;
  leasedBy: number | null;
  leaseUntil: Date | null;
  restoreVersion: string | null;
  failedReason: RestoreFailure | null;
  /** One update alone: asked for, there to be looked at, or it did not work. */
  trial: 'asked' | 'there' | 'failed' | null;
  triedAt: Date | null;
  /** What the page showed then: the name of the file and its date. */
  triedShown: string | null;
  putBackAt: Date | null;
  putBackShown: string | null;
  /** The moment in the name of the last file that a browser was given. */
  uploadAt: Date | null;
}
export const NOTHING: ProfileResume = {
  mode: null,
  chosenAt: null,
  usualKind: null,
  usualKey: null,
  usualName: null,
  jobSince: null,
  taskId: null,
  leasedBy: null,
  leaseUntil: null,
  restoreVersion: null,
  failedReason: null,
  trial: null,
  triedAt: null,
  triedShown: null,
  putBackAt: null,
  putBackShown: null,
  uploadAt: null,
};

export async function loadProfileResume(db: Sql, userId: number): Promise<ProfileResume> {
  const row = first(
    await db.query<ProfileResume>(
      `SELECT mode, chosen_at AS "chosenAt", usual_kind AS "usualKind", usual_key AS "usualKey",
         usual_name AS "usualName", job_since AS "jobSince", task_id AS "taskId",
         leased_by AS "leasedBy", lease_until AS "leaseUntil", restore_version AS "restoreVersion",
         failed_reason AS "failedReason", trial, tried_at AS "triedAt",
         tried_shown AS "triedShown", put_back_at AS "putBackAt", put_back_shown AS "putBackShown",
         upload_at AS "uploadAt"
       FROM apply_profile_resumes WHERE user_id = $1 AND site = 'naukri'`,
      [userId],
    ),
  );
  return row ?? NOTHING;
}

/** The row first and then the change: a check on an insert would look at the new values alone. */
const change = async (tx: Sql, userId: number, set: string, values: unknown[]): Promise<void> => {
  await tx.query(
    `INSERT INTO apply_profile_resumes (user_id, site) VALUES ($1, 'naukri')
     ON CONFLICT (user_id, site) DO NOTHING`,
    [userId],
  );
  await tx.query(
    `UPDATE apply_profile_resumes SET ${set}, updated_at = $2
     WHERE user_id = $1 AND site = 'naukri'`,
    [userId, ...values],
  );
};

/** Kept beside the choice, so that changing one's mind does not lose the file. */
export const putUsualFile = (
  tx: Sql,
  userId: number,
  file: { key: string; name: string },
  now: Date,
) => change(tx, userId, 'usual_key = $3, usual_name = $4', [now, file.key, file.name]);

export const putUsualKind = (tx: Sql, userId: number, kind: 'rolish' | 'file', now: Date) =>
  change(tx, userId, 'usual_kind = $3', [now, kind]);

/** Held until the end of the transaction: an account that is being deleted gets no new file. */
export async function holdAccount(tx: Sql, userId: number): Promise<boolean> {
  const { rows } = await tx.query(
    'SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL FOR SHARE',
    [userId],
  );
  return rows.length > 0;
}

export const putMode = (tx: Sql, userId: number, mode: ResumeMode, wording: string, now: Date) =>
  change(tx, userId, 'mode = $3, wording = $4, chosen_at = $2', [now, mode, wording]);

/** From here on the profile holds, or may hold, the resume of this application. */
export async function holdProfile(tx: Sql, userId: number, taskId: number, now: Date) {
  await tx.query(
    `UPDATE apply_profile_resumes SET task_id = $2, job_since = $3, failed_reason = NULL, tries = 0,
       trial = NULL,
       updated_at = $3
     WHERE user_id = $1 AND site = 'naukri'`,
    [userId, taskId, now],
  );
}

/** The moment for the name of the next file. Never the same second twice, whatever the clock says. */
export async function stampUpload(tx: Sql, userId: number, now: Date): Promise<Date> {
  const { rows } = await tx.query<{ at: Date }>(
    `UPDATE apply_profile_resumes
     SET upload_at = greatest($2::timestamptz, upload_at + interval '1 second'), updated_at = $2
     WHERE user_id = $1 AND site = 'naukri' RETURNING upload_at AS at`,
    [userId, now],
  );
  return rows[0]!.at;
}

export async function leaseRestore(
  tx: Sql,
  userId: number,
  lease: { by: number; until: Date; version: string },
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_profile_resumes SET leased_by = $2, lease_until = $3, restore_version = $4,
       tries = tries + 1, updated_at = $5,
       -- An upload that nobody reports on may still have happened.
       job_since = coalesce(job_since, $5)
     WHERE user_id = $1 AND site = 'naukri'`,
    [userId, lease.by, lease.until, lease.version, now],
  );
}

/** A browser that went away. Putting it back twice does no harm, so it is simply due again. */
export async function endOldRestore(tx: Sql, userId: number, now: Date, mostTries: number) {
  await tx.query(
    `UPDATE apply_profile_resumes SET leased_by = NULL, lease_until = NULL, restore_version = NULL,
       failed_reason = CASE WHEN tries >= $3 THEN 'changed_page' END, updated_at = $2,
       trial = CASE WHEN trial = 'asked' AND tries >= $3 THEN 'failed' ELSE trial END
     WHERE user_id = $1 AND lease_until <= $2`,
    [userId, now, mostTries],
  );
}

/** Their usual one is there again. */
export async function markPutBack(tx: Sql, userId: number, shown: string | null, now: Date) {
  await tx.query(
    `UPDATE apply_profile_resumes SET job_since = NULL, task_id = NULL, leased_by = NULL,
       lease_until = NULL, restore_version = NULL, tries = 0, failed_reason = NULL,
       trial = NULL, put_back_at = $2, put_back_shown = $3, updated_at = $2
     WHERE user_id = $1 AND site = 'naukri'`,
    [userId, now, shown],
  );
}

/** With a reason it waits for the person. Without one it is tried again. */
export async function setRestoreFailure(
  tx: Sql,
  userId: number,
  reason: RestoreFailure | null,
  now: Date,
) {
  await tx.query(
    `UPDATE apply_profile_resumes SET failed_reason = $2, leased_by = NULL, lease_until = NULL,
       restore_version = NULL, tries = 0, updated_at = $3,
       trial = CASE WHEN trial IS NOT NULL AND $2::varchar IS NOT NULL THEN 'failed' END
     WHERE user_id = $1 AND site = 'naukri'`,
    [userId, reason, now],
  );
}

/** Asked for, or taken back before a browser had it. */
export const setTrial = (tx: Sql, userId: number, trial: 'asked' | null, now: Date) =>
  change(tx, userId, 'trial = $3, tries = 0, failed_reason = NULL', [now, trial]);

/** The page showed it. It stays until they have looked, or a day has gone by. */
export const markTried = (tx: Sql, userId: number, shown: string, now: Date) =>
  change(
    tx,
    userId,
    `trial = 'there', tried_at = $2, tried_shown = $3, leased_by = NULL, lease_until = NULL,
     restore_version = NULL, tries = 0, failed_reason = NULL`,
    [now, shown],
  );

/** For erasing an account: the file goes before its name is forgotten. */
export async function loadUsualKeys(userId: number): Promise<string[]> {
  const { rows } = await sqlPool().query<{ key: string }>(
    `SELECT usual_key AS key FROM apply_profile_resumes
     WHERE user_id = $1 AND usual_key IS NOT NULL`,
    [userId],
  );
  return rows.map(({ key }) => key);
}
