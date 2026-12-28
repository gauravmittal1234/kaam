import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';
import {
  CONNECTIONS_PAGE_SIZE,
  type ImportFormat,
  type KnownFrom,
  type RoleGroup,
} from './constants';
import type { ParsedConnection } from './parse';

/**
 * All database access for the Network section. Every statement that reads or changes
 * `connections` carries `user_id = $n` for the caller: there is no way to ask this file
 * for someone else's connections.
 */

export interface ConnectionRow {
  id: number;
  firstName: string;
  lastName: string;
  profileUrl: string | null;
  connectedOn: string | null;
  companyName: string | null;
  companyKey: string | null;
  companySource: 'file' | 'candidate' | null;
  position: string | null;
  roleGroup: RoleGroup;
  roleGroupSource: 'rules' | 'ai' | 'candidate';
  isInLatestExport: boolean;
  linkedinOpenedAt: Date | null;
  /** Set only for somebody added by hand. */
  knownFrom: KnownFrom | null;
  /** The candidate's own employer or college it was at. */
  knownAt: string | null;
}

const COLUMNS = `id, first_name AS "firstName", last_name AS "lastName", profile_url AS "profileUrl",
  to_char(connected_on, 'YYYY-MM-DD') AS "connectedOn", company_name AS "companyName",
  company_key AS "companyKey",
  CASE WHEN company_name IS NOT NULL THEN company_source END AS "companySource", position,
  role_group AS "roleGroup", role_group_source AS "roleGroupSource",
  is_in_latest_export AS "isInLatestExport", linkedin_opened_at AS "linkedinOpenedAt",
  known_from AS "knownFrom", known_at AS "knownAt"`;

/** 'candidate', 'hiring', or null when there is no such user. */
export async function loadAccountKind(userId: number, tx: Sql = sqlPool()): Promise<string | null> {
  const row = first(
    await tx.query<{ kind: string }>(
      'SELECT kind FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId],
    ),
  );
  return row?.kind ?? null;
}

export type UsageKind = 'import' | 'ai_sort';

export async function countUsage(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  since: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM connection_usage WHERE user_id = $1 AND kind = $2 AND created_at > $3',
      [userId, kind, since],
    ),
  );
  return row?.n ?? 0;
}

/** Count one more, and remove everyone's marks from before `since`: they limit nothing any more. */
export async function addUsage(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  now: Date,
  since: Date,
): Promise<void> {
  await tx.query('DELETE FROM connection_usage WHERE created_at <= $1', [since]);
  await tx.query('INSERT INTO connection_usage (user_id, kind, created_at) VALUES ($1, $2, $3)', [
    userId,
    kind,
    now,
  ]);
}

export async function insertImport(
  tx: Sql,
  userId: number,
  format: ImportFormat,
  now: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO connection_imports
         (user_id, format, row_count, added_count, updated_count, missing_count, skipped_count, created_at)
       VALUES ($1, $2, 0, 0, 0, 0, 0, $3) RETURNING id`,
      [userId, format, now],
    ),
  );
  return (row as { id: number }).id;
}

export async function finishImport(
  tx: Sql,
  importId: number,
  counts: { total: number; added: number; updated: number; missing: number; skipped: number },
): Promise<void> {
  await tx.query(
    `UPDATE connection_imports
     SET row_count = $2, added_count = $3, updated_count = $4, missing_count = $5, skipped_count = $6
     WHERE id = $1`,
    [importId, counts.total, counts.added, counts.updated, counts.missing, counts.skipped],
  );
}

export interface UpsertRow extends ParsedConnection {
  companyKey: string | null;
  roleGroup: RoleGroup;
}

/** The rules place a title again, except a group set by hand, or by the AI for this same title. */
const RULES_DECIDE = `(EXCLUDED.position IS NOT NULL AND NOT connections.is_position_typed AND (connections.role_group_source = 'rules'
  OR (connections.role_group_source = 'ai' AND connections.position IS DISTINCT FROM EXCLUDED.position)))`;

export interface HeldPerson {
  id: number;
  matchKey: string;
  firstName: string;
  lastName: string;
  connectedOn: string | null;
  companyKey: string | null;
  /** Added by hand, and in no file since. */
  isByHand: boolean;
}

export async function loadHeldPeople(tx: Sql, userId: number): Promise<HeldPerson[]> {
  const { rows } = await tx.query<HeldPerson>(
    `SELECT id, match_key AS "matchKey", first_name AS "firstName", last_name AS "lastName",
            to_char(connected_on, 'YYYY-MM-DD') AS "connectedOn", company_key AS "companyKey",
            (known_from IS NOT NULL AND last_import_id IS NULL AND profile_url IS NULL) AS "isByHand"
     FROM connections WHERE user_id = $1`,
    [userId],
  );
  return rows;
}

/** Give people already held the key the new file knows them by. */
export async function updateMatchKeys(
  tx: Sql,
  userId: number,
  changes: { id: number; matchKey: string }[],
): Promise<void> {
  await tx.query(
    `UPDATE connections SET match_key = t.k, updated_at = now()
     FROM unnest($2::int[], $3::text[]) AS t(id, k)
     WHERE user_id = $1 AND connections.id = t.id`,
    [userId, changes.map((change) => change.id), changes.map((change) => change.matchKey)],
  );
}

/**
 * Add the people in a file, or update the ones already there (found by `match_key`).
 * What a file leaves empty never erases what an earlier file gave, and a company, job title
 * or role group the candidate set by hand is never overwritten. Returns how many were new.
 */
export async function upsertConnections(
  tx: Sql,
  userId: number,
  importId: number,
  rows: UpsertRow[],
): Promise<number> {
  const column = <K extends keyof UpsertRow>(key: K) => rows.map((row) => row[key]);
  const result = await tx.query<{ inserted: boolean }>(
    `INSERT INTO connections
       (user_id, match_key, first_name, last_name, profile_url, connected_on, company_name,
        company_key, company_source, position, role_group, role_group_source,
        is_in_latest_export, last_import_id)
     SELECT $1, t.k, t.fn, t.ln, t.url, t.con::date, t.co, t.cokey,
            CASE WHEN t.co IS NULL THEN NULL ELSE 'file' END, t.pos, t.rg, 'rules', true, $2
     FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
                 $9::text[], $10::text[], $11::text[])
          AS t(k, fn, ln, url, con, co, cokey, pos, rg)
     ON CONFLICT (user_id, match_key) DO UPDATE SET
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       profile_url = COALESCE(EXCLUDED.profile_url, connections.profile_url),
       connected_on = COALESCE(EXCLUDED.connected_on, connections.connected_on),
       company_name = CASE WHEN connections.company_source = 'candidate' OR EXCLUDED.company_name IS NULL
                           THEN connections.company_name ELSE EXCLUDED.company_name END,
       company_key = CASE WHEN connections.company_source = 'candidate' OR EXCLUDED.company_name IS NULL
                          THEN connections.company_key ELSE EXCLUDED.company_key END,
       company_source = CASE WHEN connections.company_source = 'candidate' OR EXCLUDED.company_name IS NULL
                             THEN connections.company_source ELSE 'file' END,
       position = CASE WHEN connections.is_position_typed THEN connections.position
                       ELSE COALESCE(EXCLUDED.position, connections.position) END,
       role_group = CASE WHEN ${RULES_DECIDE} THEN EXCLUDED.role_group ELSE connections.role_group END,
       role_group_source = CASE WHEN ${RULES_DECIDE} THEN 'rules' ELSE connections.role_group_source END,
       is_in_latest_export = true,
       last_import_id = $2,
       updated_at = now()
     RETURNING (xmax = 0) AS inserted`,
    [
      userId,
      importId,
      column('matchKey'),
      column('firstName'),
      column('lastName'),
      column('profileUrl'),
      column('connectedOn'),
      column('company'),
      column('companyKey'),
      column('position'),
      column('roleGroup'),
    ],
  );
  return result.rows.filter((row) => row.inserted).length;
}

/** Mark everyone the newest file did not mention. Returns how many that is. */
export async function markMissing(tx: Sql, userId: number, importId: number): Promise<number> {
  await tx.query(
    `UPDATE connections SET is_in_latest_export = false, updated_at = now()
     WHERE user_id = $1 AND last_import_id <> $2 AND is_in_latest_export`,
    [userId, importId],
  );
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM connections WHERE user_id = $1 AND NOT is_in_latest_export',
      [userId],
    ),
  );
  return row?.n ?? 0;
}

export async function countConnections(userId: number, tx: Sql = sqlPool()): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM connections WHERE user_id = $1', [
      userId,
    ]),
  );
  return row?.n ?? 0;
}

export interface OverviewCounts {
  total: number;
  notInLatestExport: number;
  withoutCompany: number;
}

export async function loadCounts(userId: number): Promise<OverviewCounts> {
  const row = first(
    await sqlPool().query<OverviewCounts>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE NOT is_in_latest_export)::int AS "notInLatestExport",
              count(*) FILTER (WHERE company_key IS NULL)::int AS "withoutCompany"
       FROM connections WHERE user_id = $1`,
      [userId],
    ),
  );
  return row ?? { total: 0, notInLatestExport: 0, withoutCompany: 0 };
}

/** The caller's connections counted by company, biggest first. The most common spelling names the group. */
export async function loadCompanyGroups(
  userId: number,
  limit: number,
): Promise<{ key: string; name: string; count: number }[]> {
  const { rows } = await sqlPool().query<{ key: string; name: string; count: number }>(
    `SELECT company_key AS key, mode() WITHIN GROUP (ORDER BY company_name) AS name,
            count(*)::int AS count
     FROM connections
     WHERE user_id = $1 AND company_key IS NOT NULL
     GROUP BY company_key
     ORDER BY count(*) DESC, company_key
     LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

export async function loadRoleGroupCounts(
  userId: number,
): Promise<{ roleGroup: RoleGroup; count: number }[]> {
  const { rows } = await sqlPool().query<{ roleGroup: RoleGroup; count: number }>(
    `SELECT role_group AS "roleGroup", count(*)::int AS count
     FROM connections WHERE user_id = $1 GROUP BY role_group`,
    [userId],
  );
  return rows;
}

export async function loadYears(userId: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ year: number }>(
    `SELECT DISTINCT extract(year FROM connected_on)::int AS year
     FROM connections WHERE user_id = $1 AND connected_on IS NOT NULL
     ORDER BY year DESC`,
    [userId],
  );
  return rows.map((row) => row.year);
}

export interface ImportRow {
  format: ImportFormat;
  at: Date;
  total: number;
  added: number;
  updated: number;
  missing: number;
  skipped: number;
}

export async function loadLastImport(userId: number): Promise<ImportRow | null> {
  return first(
    await sqlPool().query<ImportRow>(
      `SELECT format, created_at AS at, row_count AS total, added_count AS added,
              updated_count AS updated, missing_count AS missing, skipped_count AS skipped
       FROM connection_imports WHERE user_id = $1 ORDER BY id DESC LIMIT 1`,
      [userId],
    ),
  );
}

export interface ListFilter {
  companyKey?: string;
  noCompany?: boolean;
  roleGroup?: RoleGroup;
  year?: number;
  q?: string;
  page: number;
  /** Companies whose people come before everyone else, in this order. */
  firstKeys?: string[];
}

/** One page of the caller's connections by company, and how many fit the filter. */
export async function loadConnections(
  userId: number,
  filter: ListFilter,
): Promise<{ items: ConnectionRow[]; total: number }> {
  const where = ['user_id = $1'];
  const params: unknown[] = [userId];
  const add = (clause: (n: number) => string, value: unknown) => {
    params.push(value);
    where.push(clause(params.length));
  };
  if (filter.companyKey) add((n) => `company_key = $${n}`, filter.companyKey);
  if (filter.noCompany) where.push('company_key IS NULL');
  if (filter.roleGroup) add((n) => `role_group = $${n}`, filter.roleGroup);
  if (filter.year) add((n) => `extract(year FROM connected_on) = $${n}`, filter.year);
  if (filter.q) {
    // The search text is text, not a pattern: % and _ are matched as themselves.
    const literal = filter.q.replace(/[\\%_]/g, (char) => `\\${char}`);
    add((n) => `(first_name || ' ' || last_name) ILIKE $${n} ESCAPE '\\'`, `%${literal}%`);
  }
  const condition = where.join(' AND ');
  const count = first(
    await sqlPool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM connections WHERE ${condition}`,
      params,
    ),
  );
  const { rows } = await sqlPool().query<ConnectionRow>(
    `SELECT ${COLUMNS} FROM connections WHERE ${condition}
     ORDER BY array_position($${params.length + 2}::text[], company_key::text) NULLS LAST,
       company_key NULLS LAST, last_name, first_name, id
     LIMIT ${CONNECTIONS_PAGE_SIZE} OFFSET $${params.length + 1}`,
    [...params, (filter.page - 1) * CONNECTIONS_PAGE_SIZE, filter.firstKeys ?? []],
  );
  return { items: rows, total: count?.n ?? 0 };
}

export async function loadConnectionsByKey(
  userId: number,
  companyKey: string,
  limit: number,
): Promise<{ items: ConnectionRow[]; total: number }> {
  const count = first(
    await sqlPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM connections WHERE user_id = $1 AND company_key = $2',
      [userId, companyKey],
    ),
  );
  const { rows } = await sqlPool().query<ConnectionRow>(
    `SELECT ${COLUMNS} FROM connections WHERE user_id = $1 AND company_key = $2
     ORDER BY last_name, first_name, id LIMIT $3`,
    [userId, companyKey, limit],
  );
  return { items: rows, total: count?.n ?? 0 };
}

/**
 * Every company on Rolish, by name. Company names are public facts, not personal data. A
 * company counts only once Rolish has reviewed it, and not while it is on hold: until then its name is only a
 * claim, and could hide the real company or stand in for it.
 */
export async function loadCompanyNames(): Promise<{ id: number; name: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; name: string }>(
    `SELECT id, name FROM companies
     WHERE deleted_at IS NULL AND ${companyIsReviewedSql('companies')}
     ORDER BY id LIMIT 20000`,
  );
  return rows;
}

/** Lock the caller's own rows among `ids`. Returns the ids that are theirs. */
export async function lockOwn(tx: Sql, userId: number, ids: number[]): Promise<number[]> {
  const { rows } = await tx.query<{ id: number }>(
    'SELECT id FROM connections WHERE user_id = $1 AND id = ANY($2::int[]) FOR UPDATE',
    [userId, ids],
  );
  return rows.map((row) => row.id);
}

export async function updateCompany(
  tx: Sql,
  userId: number,
  ids: number[],
  company: { name: string; key: string } | null,
): Promise<number> {
  const result = await tx.query(
    `UPDATE connections
     SET company_name = $3, company_key = $4, company_source = $5, updated_at = now()
     WHERE user_id = $1 AND id = ANY($2::int[])`,
    // 'candidate' with no company means they cleared it, and it stays cleared.
    [userId, ids, company?.name ?? null, company?.key ?? null, 'candidate'],
  );
  return result.rowCount ?? 0;
}

/** The caller's own connection with this profile address. */
export async function loadByAddress(
  userId: number,
  profileUrl: string,
  tx: Sql = sqlPool(),
): Promise<ConnectionRow | null> {
  return first(
    await tx.query<ConnectionRow>(
      `SELECT ${COLUMNS} FROM connections WHERE user_id = $1 AND profile_url = $2
       ORDER BY id LIMIT 1`,
      [userId, profileUrl],
    ),
  );
}

export async function loadOne(
  userId: number,
  id: number,
  tx: Sql = sqlPool(),
): Promise<ConnectionRow | null> {
  return first(
    await tx.query<ConnectionRow>(
      `SELECT ${COLUMNS} FROM connections WHERE user_id = $1 AND id = $2`,
      [userId, id],
    ),
  );
}

/** Add one person by hand. They came from no file, so no later file marks them as gone. */
export async function insertByHand(
  tx: Sql,
  userId: number,
  person: { firstName: string; lastName: string; profileUrl: string },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO connections (user_id, match_key, first_name, last_name, profile_url)
       VALUES ($1, $4, $2, $3, $4) RETURNING id`,
      [userId, person.firstName, person.lastName, person.profileUrl],
    ),
  );
  return (row as { id: number }).id;
}

/** Add somebody the candidate named, with where they work and how they know them. No address. */
export async function insertKnown(
  tx: Sql,
  userId: number,
  person: {
    matchKey: string;
    firstName: string;
    lastName: string;
    company: { name: string; key: string };
    knownFrom: KnownFrom;
    knownAt: string | null;
  },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO connections (user_id, match_key, first_name, last_name, company_name,
         company_key, company_source, known_from, known_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'candidate', $7, $8) RETURNING id`,
      [
        userId,
        person.matchKey,
        person.firstName,
        person.lastName,
        person.company.name,
        person.company.key,
        person.knownFrom,
        person.knownAt,
      ],
    ),
  );
  return (row as { id: number }).id;
}

/** Say how the candidate knows somebody who is here already. */
export async function updateKnown(
  tx: Sql,
  userId: number,
  id: number,
  knownFrom: KnownFrom,
  knownAt: string | null,
): Promise<void> {
  await tx.query(
    `UPDATE connections SET known_from = $3, known_at = $4, updated_at = now()
     WHERE user_id = $1 AND id = $2`,
    [userId, id, knownFrom, knownAt],
  );
}

/** Set or clear a job title by hand. The rules place it again, unless the candidate chose the group. */
export async function updatePosition(
  tx: Sql,
  userId: number,
  id: number,
  position: string | null,
  group: RoleGroup,
): Promise<void> {
  await tx.query(
    `UPDATE connections SET position = $3::text, is_position_typed = $3::text IS NOT NULL,
       role_group = CASE WHEN role_group_source = 'candidate' THEN role_group ELSE $4 END,
       role_group_source = CASE WHEN role_group_source = 'candidate' THEN 'candidate' ELSE 'rules' END,
       updated_at = now()
     WHERE user_id = $1 AND id = $2`,
    [userId, id, position, group],
  );
}

export async function updateRoleGroup(
  userId: number,
  id: number,
  group: RoleGroup,
): Promise<number> {
  const result = await sqlPool().query(
    `UPDATE connections SET role_group = $3, role_group_source = 'candidate', updated_at = now()
     WHERE user_id = $1 AND id = $2`,
    [userId, id, group],
  );
  return result.rowCount ?? 0;
}

export async function updateOpened(userId: number, id: number, at: Date): Promise<number> {
  const result = await sqlPool().query(
    `UPDATE connections SET linkedin_opened_at = $3, updated_at = now()
     WHERE user_id = $1 AND id = $2`,
    [userId, id, at],
  );
  return result.rowCount ?? 0;
}

/** Remove one of the caller's connections for good. */
export async function removeConnection(userId: number, id: number): Promise<number> {
  const result = await sqlPool().query('DELETE FROM connections WHERE user_id = $1 AND id = $2', [
    userId,
    id,
  ]);
  return result.rowCount ?? 0;
}

/** Remove all of the caller's connections and the records of their uploads, for good. */
export async function removeEverything(tx: Sql, userId: number): Promise<number> {
  const result = await tx.query('DELETE FROM connections WHERE user_id = $1', [userId]);
  await tx.query('DELETE FROM connection_imports WHERE user_id = $1', [userId]);
  await tx.query('DELETE FROM connection_sort_runs WHERE user_id = $1', [userId]);
  return result.rowCount ?? 0;
}

/** The counts behind the daily limits. They outlive "delete all", but not the account. */
export async function removeUsage(tx: Sql, userId: number): Promise<void> {
  await tx.query('DELETE FROM connection_usage WHERE user_id = $1', [userId]);
}

/** Position titles the rules could not place and the candidate has not set, most common first. */
export async function loadUnsortedTitles(userId: number, limit: number): Promise<string[]> {
  const { rows } = await sqlPool().query<{ position: string }>(
    `SELECT position FROM connections
     WHERE user_id = $1 AND position IS NOT NULL AND role_group = 'other' AND role_group_source = 'rules'
     GROUP BY position ORDER BY count(*) DESC, position LIMIT $2`,
    [userId, limit],
  );
  return rows.map((row) => row.position);
}

export async function insertSortRun(
  tx: Sql,
  userId: number,
  titleCount: number,
  now: Date,
): Promise<void> {
  await tx.query(
    'INSERT INTO connection_sort_runs (user_id, title_count, created_at) VALUES ($1, $2, $3)',
    [userId, titleCount, now],
  );
}

/** Give an AI-chosen group to the caller's connections with exactly this title, where the rules had none. */
export async function applyAiGroup(
  userId: number,
  position: string,
  group: RoleGroup,
): Promise<number> {
  const result = await sqlPool().query(
    `UPDATE connections SET role_group = $3, role_group_source = 'ai', updated_at = now()
     WHERE user_id = $1 AND position = $2 AND role_group = 'other' AND role_group_source = 'rules'`,
    [userId, position, group],
  );
  return result.rowCount ?? 0;
}
