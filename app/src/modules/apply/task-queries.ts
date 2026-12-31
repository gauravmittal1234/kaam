import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { FormQuestion, Need, RunnerSite, TaskState } from './runner-contract';

/** The only file that names the queue's tables. Every statement takes the owner's id. */

export interface TaskRecord {
  id: number;
  roleId: number;
  site: RunnerSite;
  url: string;
  state: TaskState;
  reason: Need | null;
  questions: FormQuestion[];
  /** What they answered for this one application. */
  answers: SavedAnswer[];
  /** The fingerprint of what they read and approved. */
  version: string;
  leasedBy: number | null;
  leaseUntil: Date | null;
  tries: number;
  proof: string | null;
  finishedAt: Date | null;
  /** `submitting` was reported, and then the site asked something: Apply is not pressed again. */
  resumed: boolean;
  /** The site whose form it was, when it was not the one the job was found on. */
  appliedOn: RunnerSite | null;
  confirmedBy: ConfirmedBy | null;
  /** The file that must be on their profile before Apply is pressed. Null: the profile is left alone. */
  profileVersion: string | null;
  /** When the page showed it, in this lease. */
  profileReadyAt: Date | null;
}
export type ConfirmedBy = 'site' | 'email' | 'person';

const TASK = `id, role_id AS "roleId", site, url, state, reason, questions, answers,
  version,  leased_by AS "leasedBy", lease_until AS "leaseUntil", tries, proof, finished_at AS "finishedAt",
  resumed, applied_on AS "appliedOn", confirmed_by AS "confirmedBy",
  profile_version AS "profileVersion", profile_ready_at AS "profileReadyAt"`;

export async function loadTasks(userId: number): Promise<TaskRecord[]> {
  const { rows } = await sqlPool().query<TaskRecord>(
    `SELECT ${TASK} FROM apply_tasks WHERE user_id = $1 ORDER BY updated_at DESC, id DESC LIMIT 1000`,
    [userId],
  );
  return rows;
}

export async function loadTask(tx: Sql, userId: number, id: number): Promise<TaskRecord | null> {
  return first(
    await tx.query<TaskRecord>(
      `SELECT ${TASK} FROM apply_tasks WHERE user_id = $1 AND id = $2 FOR UPDATE`,
      [userId, id],
    ),
  );
}
export async function loadTaskForRole(
  tx: Sql,
  userId: number,
  roleId: number,
): Promise<TaskRecord | null> {
  return first(
    await tx.query<TaskRecord>(
      `SELECT ${TASK} FROM apply_tasks WHERE user_id = $1 AND role_id = $2 FOR UPDATE`,
      [userId, roleId],
    ),
  );
}

/** Approved, for the first time or again. Any lease and any earlier outcome are gone. */
export async function putApproved(
  tx: Sql,
  userId: number,
  task: { roleId: number; site: RunnerSite; url: string; version: string },
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO apply_tasks (user_id, role_id, site, url, version, state, approved_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'approved', $6, $6)
     ON CONFLICT (user_id, role_id) DO UPDATE SET
       site = EXCLUDED.site, url = EXCLUDED.url, version = EXCLUDED.version, state = 'approved', reason = NULL,
       questions = '[]', approved_at = EXCLUDED.approved_at, leased_by = NULL,
       lease_until = NULL, tries = 0, proof = NULL, finished_at = NULL, resumed = false,
       applied_on = NULL, confirmed_by = NULL,
       profile_version = NULL, profile_ready_at = NULL, profile_shown = NULL,
       updated_at = EXCLUDED.updated_at`,
    [userId, task.roleId, task.site, task.url, task.version, now],
  );
}

export interface Move {
  state: Exclude<TaskState, 'running' | 'submitting'>;
  reason?: Need | null;
  questions?: FormQuestion[];
  proof?: string | null;
  confirmedBy?: ConfirmedBy | null;
}

/** Out of a browser's hands, whatever the state. */
export async function endLease(
  tx: Sql,
  userId: number,
  id: number,
  move: Move,
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET state = $3::varchar, reason = $4, questions = $5, proof = $6,
       confirmed_by = $8,
       leased_by = NULL, lease_until = NULL,
       resumed = ($3 = 'needs_you' AND (resumed OR state = 'submitting')),
       submitted_at = CASE
         WHEN $3 = 'applied' AND NOT resumed AND state NOT IN ('submitting', 'unconfirmed')
           THEN $7::timestamptz
         -- Said only when nothing was pressed: it does not count for the day
         WHEN $3 = 'stopped' AND state = 'submitting' THEN NULL
         ELSE submitted_at END,
       finished_at = CASE WHEN $3 = 'approved' THEN NULL ELSE $7::timestamptz END, updated_at = $7
     WHERE user_id = $1 AND id = $2`,
    [
      userId,
      id,
      move.state,
      move.reason ?? null,
      JSON.stringify(move.questions ?? []),
      move.proof ?? null,
      now,
      move.confirmedBy ?? null,
    ],
  );
}

/** Their answers for this application, and back in line. What they approved stays approved. */
export async function requeue(
  tx: Sql,
  userId: number,
  id: number,
  answers: SavedAnswer[],
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET state = 'approved', reason = NULL, questions = '[]', answers = $3,
       tries = 0, finished_at = NULL, updated_at = $4
     WHERE user_id = $1 AND id = $2 AND state = 'needs_you'`,
    [userId, id, JSON.stringify(answers), now],
  );
}

export async function startLease(
  tx: Sql,
  userId: number,
  id: number,
  lease: { by: number; until: Date; profileVersion: string | null },
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET state = 'running', reason = NULL, questions = '[]', leased_by = $3,
       applied_on = CASE WHEN resumed THEN applied_on END,
       -- Every new start puts the resume there again. Half way, it stays as it was.
       profile_version = CASE WHEN resumed THEN profile_version ELSE $6 END,
       profile_ready_at = CASE WHEN resumed THEN profile_ready_at END,
       lease_until = $4, tries = tries + 1, updated_at = $5
     WHERE user_id = $1 AND id = $2 AND state = 'approved'`,
    [userId, id, lease.by, lease.until, now, lease.profileVersion],
  );
}

export async function markSubmitting(
  tx: Sql,
  userId: number,
  id: number,
  until: Date,
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET state = 'submitting', updated_at = $4,
       submitted_at = CASE WHEN resumed THEN submitted_at ELSE $4 END,
       lease_until = GREATEST(lease_until, $3)
     WHERE user_id = $1 AND id = $2 AND state = 'running'`,
    [userId, id, until, now],
  );
}

/** The portal led on to this site: from here on it counts there, and proves nothing of the portal. */
export async function setAppliedOn(
  tx: Sql,
  userId: number,
  id: number,
  site: RunnerSite,
): Promise<void> {
  await tx.query('UPDATE apply_tasks SET applied_on = $3 WHERE user_id = $1 AND id = $2', [
    userId,
    id,
    site,
  ]);
}

/** The page showed the new file. Null: a new upload begins, and what it showed before is void. */
export async function setProfileReady(
  tx: Sql,
  userId: number,
  id: number,
  ready: { at: Date; shown: string } | null,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET profile_ready_at = $3, profile_shown = $4
     WHERE user_id = $1 AND id = $2`,
    [userId, id, ready?.at ?? null, ready?.shown ?? null],
  );
}

/** Leases that ran out. Before the last press it goes back in line. After it, nobody knows. */
export async function endOldLeases(
  tx: Sql,
  userId: number,
  now: Date,
  mostTries: number,
): Promise<void> {
  await tx.query(
    `UPDATE apply_tasks SET
       state = CASE WHEN state = 'submitting' OR resumed THEN 'unconfirmed'
                    WHEN tries >= $3 THEN 'needs_you' ELSE 'approved' END,
       reason = CASE WHEN state = 'running' AND NOT resumed AND tries >= $3
                     THEN 'changed_page' END,
       finished_at = CASE WHEN state = 'submitting' OR resumed OR tries >= $3
                          THEN $2::timestamptz END,
       resumed = false,
       leased_by = NULL, lease_until = NULL, updated_at = $2
     WHERE user_id = $1 AND state IN ('running', 'submitting') AND lease_until <= $2`,
    [userId, now, mostTries],
  );
}

export async function hasLiveLease(tx: Sql, userId: number): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM apply_tasks WHERE user_id = $1 AND state IN ('running', 'submitting')`,
    [userId],
  );
  return rows.length > 0;
}

/** The site has part of one, or its form stands open for the person. */
export async function isHalfWay(tx: Sql, userId: number, site: RunnerSite): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM apply_tasks WHERE user_id = $1 AND site = $2
       AND ((state = 'needs_you' AND (resumed OR reason = 'send')) OR (state = 'approved' AND resumed))
     LIMIT 1`,
    [userId, site],
  );
  return rows.length > 0;
}

/**
 * Approved, on a site that is on, that has room today and does not wait for them to sign in or to
 * send the first one. What a site has half of comes first, and was counted when it went.
 */
export async function loadWaiting(
  tx: Sql,
  userId: number,
  sites: { site: string; perDay: number }[],
  dayStart: Date,
): Promise<TaskRecord[]> {
  const { rows } = await tx.query<TaskRecord>(
    `SELECT ${TASK} FROM apply_tasks t
     JOIN unnest($2::text[], $3::int[]) AS s (name, per_day) ON s.name = t.site
     WHERE t.user_id = $1 AND t.state = 'approved'
       AND EXISTS (SELECT 1 FROM apply_site_choices c
                   WHERE c.user_id = $1 AND c.site = t.site AND c.off_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM apply_tasks w
                       WHERE w.user_id = $1 AND COALESCE(w.applied_on, w.site) = t.site AND w.state = 'needs_you'
                         AND w.reason IN ('sign_in', 'send'))
       AND (t.resumed OR (SELECT count(*) FROM apply_tasks d
            WHERE d.user_id = $1 AND COALESCE(d.applied_on, d.site) = t.site AND d.submitted_at >= $4) < s.per_day)
     ORDER BY t.resumed DESC, t.approved_at, t.id LIMIT 50 FOR UPDATE OF t`,
    [userId, sites.map(({ site }) => site), sites.map(({ perDay }) => perDay), dayStart],
  );
  return rows;
}

export async function countSubmitted(
  userId: number,
  dayStart: Date,
): Promise<Map<RunnerSite, number>> {
  const { rows } = await sqlPool().query<{ site: RunnerSite; n: number }>(
    `SELECT COALESCE(applied_on, site) AS site, count(*)::int AS n FROM apply_tasks
     WHERE user_id = $1 AND submitted_at >= $2 GROUP BY 1`,
    [userId, dayStart],
  );
  return new Map(rows.map(({ site, n }) => [site, n]));
}

// --- the choice for each site --------------------------------------------------------

export interface SiteChoice {
  site: RunnerSite;
  chosenAt: Date;
  offReason: 'person' | 'blocked' | null;
  /** Which wording they read. */
  wording: string;
  /** One of their applications there has gone through, so Rolish may press send. */
  firstSentAt: Date | null;
  /** A browser of theirs said that Chrome lets it open this site. */
  browserAt: Date | null;
}

export async function loadChoices(db: Sql, userId: number): Promise<SiteChoice[]> {
  const { rows } = await db.query<SiteChoice>(
    `SELECT site, chosen_at AS "chosenAt", off_reason AS "offReason", wording,
       first_sent_at AS "firstSentAt", browser_at AS "browserAt"
     FROM apply_site_choices WHERE user_id = $1 ORDER BY id`,
    [userId],
  );
  return rows;
}

export async function putChoice(
  tx: Sql,
  userId: number,
  site: RunnerSite,
  wording: string,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO apply_site_choices (user_id, site, wording, chosen_at, updated_at)
     VALUES ($1, $2, $3, $4, $4)
     ON CONFLICT (user_id, site) DO UPDATE SET wording = EXCLUDED.wording,
       chosen_at = EXCLUDED.chosen_at, off_at = NULL, off_reason = NULL, updated_at = $4`,
    [userId, site, wording, now],
  );
}

export async function turnSiteOff(
  tx: Sql,
  userId: number,
  site: RunnerSite,
  reason: 'person' | 'blocked',
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_site_choices SET off_at = $4, off_reason = $3::varchar, updated_at = $4,
       -- The panel lets go of a site that said stop, and has to be asked again
       browser_at = CASE WHEN $3::varchar = 'blocked' THEN NULL ELSE browser_at END
     WHERE user_id = $1 AND site = $2`,
    [userId, site, reason, now],
  );
}

export async function markFirstSent(
  tx: Sql,
  userId: number,
  site: RunnerSite,
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_site_choices SET first_sent_at = COALESCE(first_sent_at, $3)
     WHERE user_id = $1 AND site = $2`,
    [userId, site, now],
  );
}

export async function markBrowserReady(
  tx: Sql,
  userId: number,
  sites: string[],
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE apply_site_choices SET browser_at = $3
     WHERE user_id = $1 AND site = ANY($2) AND off_at IS NULL`,
    [userId, sites, now],
  );
}

// --- answers to forms' own questions ---------------------------------------------------

export interface SavedAnswer {
  question: string;
  answer: string;
}

export async function loadSavedAnswers(db: Sql, userId: number): Promise<SavedAnswer[]> {
  const { rows } = await db.query<SavedAnswer>(
    `SELECT question, answer FROM form_answers WHERE user_id = $1 ORDER BY updated_at DESC, id
     LIMIT 300`,
    [userId],
  );
  return rows;
}

export async function putSavedAnswer(
  tx: Sql,
  userId: number,
  key: string,
  saved: SavedAnswer,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO form_answers (user_id, question_key, question, answer, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, question_key) DO UPDATE SET
       question = EXCLUDED.question, answer = EXCLUDED.answer, updated_at = EXCLUDED.updated_at`,
    [userId, key, saved.question, saved.answer, now],
  );
}

export async function deleteSavedAnswer(userId: number, key: string): Promise<void> {
  await sqlPool().query('DELETE FROM form_answers WHERE user_id = $1 AND question_key = $2', [
    userId,
    key,
  ]);
}
