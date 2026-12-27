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
  /** Actions, or the number of a record of any kind: either is enough. */
  search: { actions: string[]; subjectId: number | null } | null;
}): Promise<StaffActionRow[]> {
  const { rows } = await sqlPool().query<StaffActionRow>(
    `SELECT a.id, m.name AS "staffName", a.action, a.subject_type AS "subjectType",
       a.subject_id AS "subjectId", a.detail, a.outcome, a.created_at AS "createdAt"
     FROM staff_actions a JOIN staff_members m ON m.id = a.staff_member_id
     WHERE ($2::int IS NULL OR a.id < $2) AND ($3::varchar IS NULL OR a.action = $3)
       AND ($4::varchar[] IS NULL OR split_part(a.action, '.', 1) = ANY($4))
       AND ($5::int IS NULL OR a.staff_member_id = $5)
       AND ($6::varchar IS NULL OR (a.subject_type = $6 AND a.subject_id = $7))
       AND ($8::varchar[] IS NULL OR a.action = ANY($8) OR a.subject_id = $9)
     ORDER BY a.id DESC LIMIT $1`,
    [
      options.limit,
      options.beforeId,
      options.action,
      options.areas,
      options.staffMemberId,
      options.subject?.type ?? null,
      options.subject?.id ?? null,
      options.search?.actions ?? null,
      options.search?.subjectId ?? null,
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
