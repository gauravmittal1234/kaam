import { first, sqlPool, type Sql } from '@/lib/db/tx';

// --- the record of staff actions -------------------------------------------------

export type StaffOutcome = 'started' | 'done' | 'refused' | 'failed';

export interface StaffActionRow {
  id: number;
  staffName: string;
  action: string;
  subjectType: string | null;
  subjectId: number | null;
  detail: Record<string, unknown>;
  outcome: StaffOutcome;
  createdAt: Date;
}

export async function insertAction(entry: {
  staffMemberId: number;
  action: string;
  subjectType: string | null;
  subjectId: number | null;
  detail: Record<string, unknown>;
}): Promise<number> {
  const row = first(
    await sqlPool().query<{ id: number }>(
      `INSERT INTO staff_actions (staff_member_id, action, subject_type, subject_id, detail)
       VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id`,
      [
        entry.staffMemberId,
        entry.action,
        entry.subjectType,
        entry.subjectId,
        JSON.stringify(entry.detail),
      ],
    ),
  );
  return (row as { id: number }).id;
}

export async function insertOpened(
  staffMemberId: number,
  opened: { action: string; type?: string; id?: number },
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO staff_actions
       (staff_member_id, action, subject_type, subject_id, outcome, finished_at)
     SELECT $1, $2::varchar, $3::varchar, $4::int, 'done', now()
     WHERE NOT EXISTS (SELECT 1 FROM staff_actions
       WHERE staff_member_id = $1 AND action = $2 AND subject_id IS NOT DISTINCT FROM $4::int
         AND created_at > now() - interval '1 hour')`,
    [staffMemberId, opened.action, opened.type ?? null, opened.id ?? null],
  );
}

export async function finishAction(id: number, outcome: StaffOutcome): Promise<void> {
  await sqlPool().query(
    `UPDATE staff_actions SET outcome = $2, finished_at = now(), updated_at = now() WHERE id = $1`,
    [id, outcome],
  );
}

export async function loadActions(options: {
  limit: number;
  beforeId: number | null;
  action: string | null;
  /** The first words of the actions wanted: "company", "held_company". */
  areas: string[] | null;
  staffMemberId: number | null;
  subject: { type: string; id: number } | null;
}): Promise<StaffActionRow[]> {
  const { rows } = await sqlPool().query<StaffActionRow>(
    `SELECT a.id, m.name AS "staffName", a.action, a.subject_type AS "subjectType",
       a.subject_id AS "subjectId", a.detail, a.outcome, a.created_at AS "createdAt"
     FROM staff_actions a JOIN staff_members m ON m.id = a.staff_member_id
     WHERE ($2::int IS NULL OR a.id < $2) AND ($3::varchar IS NULL OR a.action = $3)
       AND ($4::varchar[] IS NULL OR split_part(a.action, '.', 1) = ANY($4))
       AND ($5::int IS NULL OR a.staff_member_id = $5)
       AND ($6::varchar IS NULL OR (a.subject_type = $6 AND a.subject_id = $7))
     ORDER BY a.id DESC LIMIT $1`,
    [
      options.limit,
      options.beforeId,
      options.action,
      options.areas,
      options.staffMemberId,
      options.subject?.type ?? null,
      options.subject?.id ?? null,
    ],
  );
  return rows;
}

/** Everybody with something on the record, also those who are not staff any more. */
export async function loadActors(): Promise<{ id: number; name: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; name: string }>(
    `SELECT m.id, m.name FROM staff_members m
     WHERE EXISTS (SELECT 1 FROM staff_actions a WHERE a.staff_member_id = m.id)
     ORDER BY m.name, m.id LIMIT 200`,
  );
  return rows;
}

// --- what the desk shows beside its queues ---------------------------------------

/** What paid AI cost on each of the days up to `day` ("2026-12-27"), in dollars, oldest first. */
export async function loadDailySpend(
  day: string,
  days: number,
): Promise<{ day: string; dollars: number }[]> {
  const { rows } = await sqlPool().query<{ day: string; dollars: number }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       coalesce(sum(s.cost_micros), 0)::float8 / 1000000 AS dollars
     FROM generate_series($1::date - ($2::int - 1), $1::date, interval '1 day') AS d (day)
     LEFT JOIN ai_spend s ON s.day = d.day::date
     GROUP BY d.day ORDER BY d.day`,
    [day, days],
  );
  return rows;
}

export interface FoundInsider {
  insiderId: number;
  firstName: string;
  roleTitle: string;
  companyName: string | null;
  isSuspended: boolean;
  /** The newest session, to open it. */
  lastSessionId: number | null;
  sessions: number;
}

/** Insiders by a part of their company's name, or, with none, the ones suspended now. */
export async function loadInsiders(pattern: string | null): Promise<FoundInsider[]> {
  const { rows } = await sqlPool().query<FoundInsider>(
    `SELECT p.id AS "insiderId", p.first_name AS "firstName", p.role_title AS "roleTitle",
       c.name AS "companyName", p.suspended_at IS NOT NULL AS "isSuspended",
       (SELECT max(s.id) FROM insider_sessions s WHERE s.insider_profile_id = p.id)
         AS "lastSessionId",
       (SELECT count(*)::int FROM insider_sessions s WHERE s.insider_profile_id = p.id)
         AS sessions
     FROM insider_profiles p LEFT JOIN companies c ON c.id = p.company_id
     WHERE p.deleted_at IS NULL
       AND CASE WHEN $1::varchar IS NULL THEN p.suspended_at IS NOT NULL
           ELSE c.name ILIKE $1 END
     ORDER BY c.name, p.first_name, p.id LIMIT 50`,
    [pattern],
  );
  return rows;
}

// --- alerts ----------------------------------------------------------------------

export async function loadLastAlertAt(tx: Sql): Promise<Date | null> {
  const row = first(
    await tx.query<{ at: Date | null }>('SELECT max(notified_at) AS at FROM staff_alerts'),
  );
  return row?.at ?? null;
}

/** What has been said already about these items, as "id:stage". */
export async function loadSaid(tx: Sql, queue: string, itemIds: number[]): Promise<Set<string>> {
  const { rows } = await tx.query<{ said: string }>(
    `SELECT item_id || ':' || stage AS said FROM staff_alerts
     WHERE queue = $1 AND item_id = ANY($2::int[])`,
    [queue, itemIds],
  );
  return new Set(rows.map((row) => row.said));
}

export async function insertAlerts(
  tx: Sql,
  alerts: { queue: string; itemId: number; stage: string }[],
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO staff_alerts (queue, item_id, stage, notified_at)
     SELECT queue, item_id, stage, $4
     FROM unnest($1::varchar[], $2::int[], $3::varchar[]) AS t (queue, item_id, stage)
     ON CONFLICT DO NOTHING`,
    [
      alerts.map((alert) => alert.queue),
      alerts.map((alert) => alert.itemId),
      alerts.map((alert) => alert.stage),
      now,
    ],
  );
}
