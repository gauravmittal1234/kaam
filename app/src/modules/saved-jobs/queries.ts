import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { DuePerson, JobPerson, JobSource, Relation } from './types';

/** The only file that names the tables `job_sources` and `job_people`, apart from the erase step. */

const SOURCE = `site, url, is_post AS "isPost", how_to_apply AS "howToApply"`;

export async function putSource(
  userId: number,
  roleId: number,
  source: JobSource,
  now: Date,
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO job_sources (user_id, role_id, site, url, is_post, how_to_apply, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     ON CONFLICT (user_id, role_id) DO UPDATE
       SET site = EXCLUDED.site, url = EXCLUDED.url, is_post = EXCLUDED.is_post,
           how_to_apply = coalesce(EXCLUDED.how_to_apply, job_sources.how_to_apply),
           updated_at = EXCLUDED.updated_at`,
    [userId, roleId, source.site, source.url, source.isPost, source.howToApply, now],
  );
}

export async function loadSources(
  userId: number,
  roleIds: number[],
): Promise<Map<number, JobSource>> {
  if (roleIds.length === 0) return new Map();
  const { rows } = await sqlPool().query<JobSource & { roleId: number }>(
    `SELECT role_id AS "roleId", ${SOURCE} FROM job_sources
     WHERE user_id = $1 AND role_id = ANY($2::int[])`,
    [userId, roleIds],
  );
  return new Map(rows.map(({ roleId, ...source }) => [roleId, source]));
}

/** The job the caller saved from exactly this page. */
export async function findRoleSavedFrom(userId: number, url: string): Promise<number | null> {
  const row = first(
    await sqlPool().query<{ roleId: number }>(
      `SELECT s.role_id AS "roleId" FROM job_sources s JOIN roles r ON r.id = s.role_id
       WHERE s.user_id = $1 AND s.url = $2 AND r.closed_at IS NULL ORDER BY s.id DESC LIMIT 1`,
      [userId, url],
    ),
  );
  return row?.roleId ?? null;
}

const PERSON = `p.id, p.role_id AS "roleId", p.relation, p.full_name AS name, p.title, p.company,
  p.profile_url AS "profileUrl", p.email, p.note, p.remind_on::text AS "remindOn",
  p.done_at IS NOT NULL AS "isDone"`;

export async function loadPeople(userId: number, roleIds: number[]): Promise<JobPerson[]> {
  if (roleIds.length === 0) return [];
  const { rows } = await sqlPool().query<JobPerson>(
    `SELECT ${PERSON} FROM job_people p
     WHERE p.user_id = $1 AND p.role_id = ANY($2::int[]) AND p.deleted_at IS NULL
     ORDER BY p.id LIMIT 500`,
    [userId, roleIds],
  );
  return rows;
}

/** Those with this profile address, on any job of the caller. */
export async function loadPeopleAt(userId: number, profileUrl: string): Promise<DuePerson[]> {
  const { rows } = await sqlPool().query<DuePerson>(
    `SELECT ${PERSON}, r.title AS "roleTitle", c.name AS "companyName"
     FROM job_people p JOIN roles r ON r.id = p.role_id JOIN companies c ON c.id = r.company_id
     WHERE p.user_id = $1 AND p.profile_url = $2 AND p.deleted_at IS NULL
     ORDER BY p.id DESC LIMIT 20`,
    [userId, profileUrl],
  );
  return rows;
}

export async function loadDuePeople(userId: number, day: string): Promise<DuePerson[]> {
  const { rows } = await sqlPool().query<DuePerson>(
    `SELECT ${PERSON}, r.title AS "roleTitle", c.name AS "companyName"
     FROM job_people p JOIN roles r ON r.id = p.role_id JOIN companies c ON c.id = r.company_id
     WHERE p.user_id = $1 AND p.remind_on <= $2::date AND p.done_at IS NULL AND p.deleted_at IS NULL
     ORDER BY p.remind_on, p.id LIMIT 20`,
    [userId, day],
  );
  return rows;
}

export interface PersonRow {
  relation: Relation;
  name: string;
  title: string | null;
  company: string | null;
  profileUrl: string | null;
  email: string | null;
  emailSource: 'job_post' | 'candidate' | null;
  note: string | null;
  remindOn: string | null;
}

/** The same person on the same job: by their profile, or by their name where there is none. */
export async function findSamePerson(
  tx: Sql,
  userId: number,
  roleId: number,
  person: Pick<PersonRow, 'name' | 'profileUrl'>,
): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      `SELECT id FROM job_people
       WHERE user_id = $1 AND role_id = $2 AND deleted_at IS NULL
         AND CASE WHEN $3::text IS NOT NULL AND profile_url IS NOT NULL
               THEN profile_url = $3 ELSE lower(full_name) = lower($4) END
       ORDER BY id LIMIT 1`,
      [userId, roleId, person.profileUrl, person.name],
    ),
  );
  return row?.id ?? null;
}

export async function countPeople(tx: Sql, userId: number, roleId: number): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM job_people
       WHERE user_id = $1 AND role_id = $2 AND deleted_at IS NULL`,
      [userId, roleId],
    ),
  );
  return row?.n ?? 0;
}

export async function insertPerson(
  tx: Sql,
  userId: number,
  roleId: number,
  row: PersonRow,
  now: Date,
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO job_people (user_id, role_id, relation, full_name, title, company, profile_url,
       email, email_source, note, remind_on, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING id`,
    [
      ...[userId, roleId, row.relation, row.name, row.title, row.company, row.profileUrl],
      ...[row.email, row.emailSource, row.note, row.remindOn, now],
    ],
  );
  return (rows[0] as { id: number }).id;
}

/** What is said again replaces; what is left out this time stays as it was. A new day opens it again. */
export async function mergePerson(tx: Sql, id: number, row: PersonRow, now: Date): Promise<void> {
  await tx.query(
    `UPDATE job_people SET relation = $2, full_name = $3, title = coalesce($4, title),
       company = coalesce($5, company), profile_url = coalesce($6, profile_url),
       email = coalesce($7, email), email_source = CASE WHEN $7 IS NULL THEN email_source ELSE $8 END,
       note = coalesce($9, note), remind_on = coalesce($10::date, remind_on),
       done_at = CASE WHEN $10::date IS NULL THEN done_at ELSE NULL END, updated_at = $11
     WHERE id = $1`,
    [
      ...[id, row.relation, row.name, row.title, row.company, row.profileUrl],
      ...[row.email, row.emailSource, row.note, row.remindOn, now],
    ],
  );
}

export async function closePerson(
  userId: number,
  id: number,
  how: 'done' | 'removed',
  now: Date,
): Promise<boolean> {
  const column = how === 'done' ? 'done_at' : 'deleted_at';
  const { rowCount } = await sqlPool().query(
    `UPDATE job_people SET ${column} = $3, updated_at = $3
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [id, userId, now],
  );
  return rowCount === 1;
}

/** Those a pitch for the job could go to, by name and, where there is one, by address. */
export async function loadPeopleToWriteTo(
  userId: number,
  roleId: number,
): Promise<Pick<PersonRow, 'relation' | 'name' | 'email' | 'emailSource'>[]> {
  const { rows } = await sqlPool().query<
    Pick<PersonRow, 'relation' | 'name' | 'email' | 'emailSource'>
  >(
    `SELECT relation, full_name AS name, email, email_source AS "emailSource" FROM job_people
     WHERE user_id = $1 AND role_id = $2 AND relation <> 'word_in' AND deleted_at IS NULL
     ORDER BY id LIMIT 20`,
    [userId, roleId],
  );
  return rows;
}
