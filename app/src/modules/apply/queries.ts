import { first, sqlPool, type Sql } from '@/lib/db/tx';

/** The only file that names this module's tables. Every statement takes the owner's id. */

export interface ReadyRecord {
  roleId: number;
  stored: unknown;
  sourceKey: string;
  madeBy: 'ai' | 'own';
  why: string;
  note: string;
  openedAt: Date | null;
}

const READY = `role_id AS "roleId", resume AS stored, source_key AS "sourceKey", made_by AS "madeBy",
  why, note, opened_at AS "openedAt"`;

export async function loadReady(userId: number, roleId: number): Promise<ReadyRecord | null> {
  return first(
    await sqlPool().query<ReadyRecord>(
      `SELECT ${READY} FROM ready_applications WHERE user_id = $1 AND role_id = $2`,
      [userId, roleId],
    ),
  );
}

export async function loadAllReady(userId: number): Promise<ReadyRecord[]> {
  const { rows } = await sqlPool().query<ReadyRecord>(
    `SELECT ${READY} FROM ready_applications WHERE user_id = $1 ORDER BY made_at DESC, id DESC
     LIMIT 1000`,
    [userId],
  );
  return rows;
}

/** Which jobs are ready, the newest first, without the resumes themselves. */
export async function loadReadyMarks(
  userId: number,
): Promise<{ roleId: number; openedAt: Date | null }[]> {
  const { rows } = await sqlPool().query<{ roleId: number; openedAt: Date | null }>(
    `SELECT role_id AS "roleId", opened_at AS "openedAt" FROM ready_applications
     WHERE user_id = $1 ORDER BY made_at DESC, id DESC LIMIT 300`,
    [userId],
  );
  return rows;
}

export async function putReady(
  userId: number,
  row: Omit<ReadyRecord, 'openedAt' | 'note'>,
  now: Date,
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO ready_applications
       (user_id, role_id, resume, source_key, made_by, why, made_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     ON CONFLICT (user_id, role_id) DO UPDATE SET
       resume = EXCLUDED.resume, source_key = EXCLUDED.source_key, made_by = EXCLUDED.made_by,
       why = EXCLUDED.why, opened_at = NULL, made_at = EXCLUDED.made_at,
       updated_at = EXCLUDED.updated_at`,
    [userId, row.roleId, JSON.stringify(row.stored), row.sourceKey, row.madeBy, row.why, now],
  );
}

export async function updateWords(
  userId: number,
  roleId: number,
  words: { why?: string; note?: string },
  now: Date,
): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE ready_applications
        SET why = COALESCE($3, why), note = COALESCE($4, note), updated_at = $5
      WHERE user_id = $1 AND role_id = $2`,
    [userId, roleId, words.why ?? null, words.note ?? null, now],
  );
  return rowCount === 1;
}

export async function setOpened(userId: number, roleId: number, at: Date | null): Promise<void> {
  await sqlPool().query(
    'UPDATE ready_applications SET opened_at = $3, updated_at = now() WHERE user_id = $1 AND role_id = $2',
    [userId, roleId, at],
  );
}

// --- one row a person --------------------------------------------------------------

export interface ApplySettings {
  workPermission: string;
  relocation: string;
  askedOn: string | null;
  askedCount: number;
  mailOnAt: Date | null;
}
export const NO_SETTINGS: ApplySettings = {
  workPermission: '',
  relocation: '',
  askedOn: null,
  askedCount: 0,
  mailOnAt: null,
};

export async function loadApplySettings(userId: number): Promise<ApplySettings> {
  const row = first(
    await sqlPool().query<ApplySettings>(
      `SELECT work_permission AS "workPermission", relocation, asked_on::text AS "askedOn",
              asked_count AS "askedCount", mail_on_at AS "mailOnAt"
       FROM apply_settings WHERE user_id = $1`,
      [userId],
    ),
  );
  return row ?? NO_SETTINGS;
}

/** Their yes to looking for job sites' emails in their Gmail, or its end. */
export async function setMailOn(userId: number, at: Date | null): Promise<void> {
  await sqlPool().query(
    `INSERT INTO apply_settings AS s (user_id, mail_on_at) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       mail_on_at = CASE WHEN $2::timestamptz IS NULL THEN NULL
                         ELSE COALESCE(s.mail_on_at, $2) END,
       mail_read_at = CASE WHEN $2::timestamptz IS NULL THEN NULL ELSE s.mail_read_at END,
       updated_at = now()`,
    [userId, at],
  );
}

/** Whose inbox is looked at next. Each is marked as it is taken, so one that fails waits its turn. */
export async function takeDueInboxes(
  now: Date,
  before: Date,
  most: number,
): Promise<{ userId: number; readAt: Date | null; onAt: Date }[]> {
  const { rows } = await sqlPool().query<{ userId: number; readAt: Date | null; onAt: Date }>(
    `WITH due AS (
       SELECT id, mail_read_at FROM apply_settings
        WHERE mail_on_at IS NOT NULL AND (mail_read_at IS NULL OR mail_read_at < $2)
        ORDER BY mail_read_at NULLS FIRST, id LIMIT $3 FOR UPDATE SKIP LOCKED)
     UPDATE apply_settings s SET mail_read_at = $1 FROM due WHERE s.id = due.id
     RETURNING s.user_id AS "userId", due.mail_read_at AS "readAt", s.mail_on_at AS "onAt"`,
    [now, before, most],
  );
  return rows;
}

/** False when this email was looked at before. */
export async function noteMailSeen(userId: number, key: string): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    'INSERT INTO site_mail_seen (user_id, mail_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, key],
  );
  return rowCount === 1;
}
export async function forgetMailSeen(userId: number, key: string): Promise<void> {
  await sqlPool().query('DELETE FROM site_mail_seen WHERE user_id = $1 AND mail_key = $2', [
    userId,
    key,
  ]);
}
export async function clearMailSeen(before: Date): Promise<void> {
  await sqlPool().query('DELETE FROM site_mail_seen WHERE created_at < $1', [before]);
}

export async function putAnswers(
  userId: number,
  answers: { workPermission: string; relocation: string },
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO apply_settings (user_id, work_permission, relocation) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       work_permission = EXCLUDED.work_permission, relocation = EXCLUDED.relocation,
       updated_at = now()`,
    [userId, answers.workPermission, answers.relocation],
  );
}

/** Take one of today's runs. False: none is left. One statement, so presses at once cannot pass it. */
export async function claimRun(userId: number, day: string, most: number): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `INSERT INTO apply_settings AS s (user_id, asked_on, asked_count) VALUES ($1, $2, 1)
     ON CONFLICT (user_id) DO UPDATE SET
       asked_on = $2,
       asked_count = CASE WHEN s.asked_on = $2 THEN s.asked_count + 1 ELSE 1 END,
       updated_at = now()
     WHERE s.asked_on IS DISTINCT FROM $2 OR s.asked_count < $3`,
    [userId, day, most],
  );
  return rowCount === 1;
}

// --- job sites ---------------------------------------------------------------------

export interface SiteRecord {
  site: string;
  profileUrl: string | null;
}

export async function loadSites(userId: number): Promise<SiteRecord[]> {
  const { rows } = await sqlPool().query<SiteRecord>(
    `SELECT site, profile_url AS "profileUrl" FROM job_sites WHERE user_id = $1 ORDER BY id LIMIT 60`,
    [userId],
  );
  return rows;
}

export async function putSite(userId: number, row: SiteRecord): Promise<void> {
  await sqlPool().query(
    `INSERT INTO job_sites (user_id, site, profile_url) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, site) DO UPDATE SET
       profile_url = EXCLUDED.profile_url, updated_at = now()`,
    [userId, row.site, row.profileUrl],
  );
}

export async function deleteSite(userId: number, site: string): Promise<void> {
  await sqlPool().query('DELETE FROM job_sites WHERE user_id = $1 AND site = $2', [userId, site]);
}

// --- what emails brought -----------------------------------------------------------

export interface Find {
  roleId: number;
  site: string;
  url: string | null;
  foundAt: Date;
}

export async function loadFinds(userId: number): Promise<Find[]> {
  const { rows } = await sqlPool().query<Find>(
    `SELECT role_id AS "roleId", site, url, found_at AS "foundAt" FROM job_finds
     WHERE user_id = $1 ORDER BY found_at DESC, id DESC LIMIT 2000`,
    [userId],
  );
  return rows;
}

export async function countFinds(tx: Sql, userId: number, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM job_finds WHERE user_id = $1 AND found_at >= $2',
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

export async function putFind(userId: number, find: Find): Promise<void> {
  await sqlPool().query(
    `INSERT INTO job_finds (user_id, role_id, site, url, found_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, role_id, site) DO UPDATE SET
       url = COALESCE(EXCLUDED.url, job_finds.url)`,
    [userId, find.roleId, find.site, find.url, find.foundAt],
  );
}

/** The post was pasted, and that made a new job out of the old one. */
export async function moveFinds(userId: number, from: number, to: number): Promise<void> {
  await sqlPool().query(
    `UPDATE job_finds f SET role_id = $3 WHERE user_id = $1 AND role_id = $2
       AND NOT EXISTS (SELECT 1 FROM job_finds o
                       WHERE o.user_id = $1 AND o.role_id = $3 AND o.site = f.site)`,
    [userId, from, to],
  );
}

// --- "we received your application" ------------------------------------------------

export interface Receipt {
  roleId: number;
  site: string;
  receivedOn: string;
}

export async function loadReceipts(userId: number): Promise<Receipt[]> {
  const { rows } = await sqlPool().query<Receipt>(
    `SELECT role_id AS "roleId", site, received_on::text AS "receivedOn" FROM site_receipts
     WHERE user_id = $1 AND closed_at IS NULL ORDER BY id DESC LIMIT 100`,
    [userId],
  );
  return rows;
}

/** False when this email's job was moved before. What a person took back stays taken back. */
export async function putReceipt(userId: number, receipt: Receipt): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `INSERT INTO site_receipts (user_id, role_id, site, received_on) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, role_id) DO NOTHING`,
    [userId, receipt.roleId, receipt.site, receipt.receivedOn],
  );
  return rowCount === 1;
}

export async function closeReceipt(userId: number, roleId: number, now: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE site_receipts SET closed_at = $3
     WHERE user_id = $1 AND role_id = $2 AND closed_at IS NULL`,
    [userId, roleId, now],
  );
}
