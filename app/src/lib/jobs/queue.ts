import { sql } from 'drizzle-orm';
import { getPool, type DbOrTx } from '@/lib/db';
import type { Job, JobStatus } from '@/lib/db/schema';
import { safeErrorText } from '@/lib/logger';

/**
 * A small job queue on the `jobs` table.
 *
 * - `enqueue` adds work; `claim` hands one due job to one worker
 *   (`FOR UPDATE SKIP LOCKED`, so workers never wait on or share a row).
 * - `complete` finishes it; `fail` re-queues it with a growing delay, or marks it
 *   `dead` once its attempts are used up. Both act only for the worker that holds the
 *   job (`locked_by`), so a worker that lost a job cannot finish it under another's feet.
 * - The worker calls `heartbeat` while a handler runs, which refreshes `locked_at`.
 *   A job whose lock has not been refreshed for STALE_LOCK_SECONDS belongs to a worker
 *   that died, and is taken over.
 *
 * Handlers must be safe to run more than once: a job can be retried after a crash.
 */

export const DEFAULT_MAX_ATTEMPTS = 5;
/** How often a worker refreshes the lock on the job it is running. */
export const HEARTBEAT_SECONDS = 30;
/** Ten missed heartbeats. */
export const STALE_LOCK_SECONDS = 5 * 60;
const MAX_ERROR_LENGTH = 2000;

const COLUMNS = `id, kind, payload, status, attempt_count, max_attempts, run_at,
  locked_at, locked_by, last_error, finished_at, created_at, updated_at`;

interface JobRow {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempt_count: number;
  max_attempts: number;
  run_at: Date;
  locked_at: Date | null;
  locked_by: string | null;
  last_error: string | null;
  finished_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function toJob(row: JobRow): Job {
  return {
    id: row.id,
    kind: row.kind,
    payload: row.payload,
    status: row.status,
    attemptCount: row.attempt_count,
    maxAttempts: row.max_attempts,
    runAt: row.run_at,
    lockedAt: row.locked_at,
    lockedBy: row.locked_by,
    lastError: row.last_error,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Seconds to wait before attempt `attempt + 1`: 30, 60, 120 … capped at one hour. */
export function backoffSeconds(attempt: number): number {
  return Math.min(30 * 2 ** Math.max(0, attempt - 1), 3600);
}

export interface EnqueueOptions {
  runAt?: Date;
  maxAttempts?: number;
}

export async function enqueue(
  kind: string,
  payload: Record<string, unknown> = {},
  options: EnqueueOptions = {},
): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO jobs (kind, payload, run_at, max_attempts)
     VALUES ($1, $2::jsonb, COALESCE($3, now()), $4)
     RETURNING id`,
    [
      kind,
      JSON.stringify(payload),
      options.runAt ?? null,
      options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    ],
  );
  return (rows[0] as { id: number }).id;
}

/**
 * Like `enqueue`, inside the caller's transaction: the job exists if and only if that
 * transaction commits, so a record that says "queued" always has its job.
 */
export async function enqueueIn(
  tx: DbOrTx,
  kind: string,
  payload: Record<string, unknown> = {},
  options: EnqueueOptions = {},
): Promise<void> {
  await tx.execute(
    sql`INSERT INTO jobs (kind, payload, run_at, max_attempts)
        VALUES (${kind}, ${JSON.stringify(payload)}::jsonb,
                COALESCE(${options.runAt?.toISOString() ?? null}::timestamptz, now()),
                ${options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS})`,
  );
}

/**
 * Like `enqueue`, unless a job of this kind with the same payload is already waiting
 * to start: then nothing is added and null is returned. A job that has already started
 * does not count, so a change arriving mid-run still gets its own run afterwards.
 * Two callers at the same instant may both add one; handlers are safe to run twice.
 */
export async function enqueueUnique(
  kind: string,
  payload: Record<string, unknown> = {},
  options: EnqueueOptions = {},
): Promise<number | null> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO jobs (kind, payload, run_at, max_attempts)
     SELECT $1::varchar, $2::jsonb, COALESCE($3::timestamptz, now()), $4::smallint
     WHERE NOT EXISTS (
       SELECT 1 FROM jobs WHERE kind = $1::varchar AND status = 'queued' AND payload = $2::jsonb
     )
     RETURNING id`,
    [
      kind,
      JSON.stringify(payload),
      options.runAt ?? null,
      options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    ],
  );
  return rows[0]?.id ?? null;
}

/** Whether a job of this kind with the same payload is waiting to start or running now. */
export async function isQueuedOrRunning(
  kind: string,
  payload: Record<string, unknown> = {},
): Promise<boolean> {
  const { rowCount } = await getPool().query(
    `SELECT 1 FROM jobs
     WHERE kind = $1 AND status IN ('queued', 'running') AND payload = $2::jsonb LIMIT 1`,
    [kind, JSON.stringify(payload)],
  );
  return rowCount === 1;
}

export interface ClaimOptions {
  /** Only these kinds. Omit for any kind; an empty list claims nothing. */
  kinds?: string[];
  now?: Date;
}

export async function claim(workerId: string, options: ClaimOptions = {}): Promise<Job | null> {
  if (options.kinds && options.kinds.length === 0) return null;
  // The database keeps microseconds and this clock drops them: without the extra millisecond, a
  // job queued in this very one would look as if it were still to come.
  const now = options.now ?? new Date(Date.now() + 1);
  const staleBefore = new Date(now.getTime() - STALE_LOCK_SECONDS * 1000);

  // A stale job that has no attempts left is marked dead and the next one is tried.
  for (;;) {
    const { rows } = await getPool().query<JobRow>(
      `WITH next AS (
         SELECT id FROM jobs
         WHERE run_at <= $1
           AND (status = 'queued' OR (status = 'running' AND locked_at <= $2))
           AND ($3::text[] IS NULL OR kind = ANY($3::text[]))
         ORDER BY run_at, id
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       )
       UPDATE jobs SET
         status        = CASE WHEN jobs.attempt_count >= jobs.max_attempts THEN 'dead' ELSE 'running' END,
         attempt_count = CASE WHEN jobs.attempt_count >= jobs.max_attempts THEN jobs.attempt_count ELSE jobs.attempt_count + 1 END,
         locked_at     = CASE WHEN jobs.attempt_count >= jobs.max_attempts THEN NULL ELSE $1 END,
         locked_by     = CASE WHEN jobs.attempt_count >= jobs.max_attempts THEN NULL ELSE $4 END,
         finished_at   = CASE WHEN jobs.attempt_count >= jobs.max_attempts THEN $1 ELSE NULL END,
         last_error    = CASE WHEN jobs.attempt_count >= jobs.max_attempts
                              THEN 'Worker stopped while running the last attempt.' ELSE jobs.last_error END,
         updated_at    = $1
       FROM next WHERE jobs.id = next.id
       RETURNING ${COLUMNS.replace(/(\w+)/g, 'jobs.$1')}`,
      [now, staleBefore, options.kinds ?? null, workerId],
    );
    const row = rows[0];
    if (!row) return null;
    if (row.status === 'running') return toJob(row);
  }
}

/** Finish a job; the error of an earlier try goes. False means this worker no longer holds it and nothing was changed. */
export async function complete(
  id: number,
  workerId: string,
  options: { now?: Date } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const { rowCount } = await getPool().query(
    `UPDATE jobs SET status = 'done', locked_at = NULL, locked_by = NULL, last_error = NULL,
            finished_at = $2, updated_at = $2
     WHERE id = $1 AND status = 'running' AND locked_by = $3`,
    [id, now, workerId],
  );
  return rowCount === 1;
}

/**
 * Record a failed attempt, with the error cleaned as in the log. Returns the job's new status, or 'lost' when this worker
 * no longer holds the job, in which case nothing was changed.
 */
export async function fail(
  id: number,
  workerId: string,
  error: unknown,
  options: { now?: Date } = {},
): Promise<'queued' | 'dead' | 'lost'> {
  const now = options.now ?? new Date();
  const message = safeErrorText(error).slice(0, MAX_ERROR_LENGTH);
  const { rows } = await getPool().query<{ status: 'queued' | 'dead' }>(
    `UPDATE jobs SET
       status      = CASE WHEN attempt_count >= max_attempts THEN 'dead' ELSE 'queued' END,
       run_at      = CASE WHEN attempt_count >= max_attempts THEN run_at
                          ELSE $2::timestamptz + make_interval(secs => LEAST(30 * power(2, GREATEST(attempt_count - 1, 0)), 3600)) END,
       finished_at = CASE WHEN attempt_count >= max_attempts THEN $2::timestamptz ELSE NULL END,
       locked_at   = NULL,
       locked_by   = NULL,
       last_error  = $3,
       updated_at  = $2
     WHERE id = $1 AND status = 'running' AND locked_by = $4
     RETURNING status`,
    [id, now, message, workerId],
  );
  return rows[0]?.status ?? 'lost';
}

/** Say "still working". False means this worker no longer holds the job and must stop. */
export async function heartbeat(
  id: number,
  workerId: string,
  options: { now?: Date } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const { rowCount } = await getPool().query(
    `UPDATE jobs SET locked_at = $2, updated_at = $2
     WHERE id = $1 AND status = 'running' AND locked_by = $3`,
    [id, now, workerId],
  );
  return rowCount === 1;
}

export async function getJob(id: number): Promise<Job | null> {
  const { rows } = await getPool().query<JobRow>(`SELECT ${COLUMNS} FROM jobs WHERE id = $1`, [id]);
  return rows[0] ? toJob(rows[0]) : null;
}
