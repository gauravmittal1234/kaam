import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type {
  ConsentRecord,
  CreateSessionRequest,
  EmployerCheckRecord,
  FinishReason,
  Platform,
  Track,
} from './contract';
import type { MarkInput, Setting, Source } from './page-contract';

/**
 * All database access for the notetaker. Rows here are deleted for real: the contract and
 * decision 12 promise that a deleted recording is gone, not hidden.
 */

export interface PersonRow {
  id: number;
  kind: string;
}

export async function loadPerson(userId: number, tx: Sql = sqlPool()): Promise<PersonRow | null> {
  return first(
    await tx.query<PersonRow>('SELECT id, kind FROM users WHERE id = $1 AND deleted_at IS NULL', [
      userId,
    ]),
  );
}

/** First name only, from the account or the confirmed profile. */
export async function loadFirstName(userId: number): Promise<string | null> {
  const row = first(
    await sqlPool().query<{ name: string | null }>(
      `SELECT COALESCE(NULLIF(trim(u.display_name), ''), p.full_name) AS name
       FROM users u LEFT JOIN candidate_profiles p ON p.user_id = u.id AND p.deleted_at IS NULL
       WHERE u.id = $1 LIMIT 1`,
      [userId],
    ),
  );
  return row?.name?.trim().split(/\s+/)[0]?.slice(0, 80) || null;
}

/** The name on the confirmed profile: what the candidate signs with. */
export async function loadProfileName(userId: number): Promise<string | null> {
  const row = first(
    await sqlPool().query<{ name: string }>(
      `SELECT full_name AS name FROM candidate_profiles WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId],
    ),
  );
  return row?.name.trim() || null;
}

// --- use counts --------------------------------------------------------------------

export type UsageKind = 'session' | 'audio' | 'summary' | 'code';

export async function addUsage(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  amount: number,
  now: Date,
): Promise<void> {
  await tx.query(
    'INSERT INTO notetaker_usage (user_id, kind, amount, created_at) VALUES ($1, $2, $3, $4)',
    [userId, kind, amount, now],
  );
}

export async function sumUsage(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  since: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT COALESCE(sum(amount), 0)::int AS n FROM notetaker_usage
       WHERE user_id = $1 AND kind = $2 AND created_at > $3`,
      [userId, kind, since],
    ),
  );
  return row?.n ?? 0;
}

// --- pairing and tokens ------------------------------------------------------------

export async function putPairingCode(
  tx: Sql,
  userId: number,
  codeHash: string,
  expiresAt: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO notetaker_pairing_codes (user_id, code_hash, expires_at) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE
       SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, updated_at = now()`,
    [userId, codeHash, expiresAt],
  );
}

/** Use a code up. Null when there is no such code, or it has run out. */
export async function takePairingCode(
  tx: Sql,
  codeHash: string,
  now: Date,
): Promise<number | null> {
  const row = first(
    await tx.query<{ userId: number }>(
      `DELETE FROM notetaker_pairing_codes c USING users u
       WHERE c.code_hash = $1 AND c.expires_at > $2
         AND u.id = c.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
       RETURNING c.user_id AS "userId"`,
      [codeHash, now],
    ),
  );
  return row?.userId ?? null;
}

export async function countPairingFailures(tx: Sql, ipHash: string, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM notetaker_pairing_failures
       WHERE ip_hash = $1 AND created_at > $2`,
      [ipHash, since],
    ),
  );
  return row?.n ?? 0;
}

export async function insertPairingFailure(tx: Sql, ipHash: string, now: Date): Promise<void> {
  await tx.query('INSERT INTO notetaker_pairing_failures (ip_hash, created_at) VALUES ($1, $2)', [
    ipHash,
    now,
  ]);
}

export async function insertToken(
  tx: Sql,
  row: { userId: number; tokenHash: string; deviceLabel: string; expiresAt: Date },
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO notetaker_tokens (user_id, token_hash, device_label, expires_at)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [row.userId, row.tokenHash, row.deviceLabel, row.expiresAt],
  );
  return (rows[0] as { id: number }).id;
}

/** A token that still works: not revoked, not run out, held by a candidate who is here. */
export async function loadToken(
  tokenHash: string,
  now: Date,
): Promise<{ id: number; userId: number; email: string; lastUsedAt: Date | null } | null> {
  return first(
    await sqlPool().query<{ id: number; userId: number; email: string; lastUsedAt: Date | null }>(
      `SELECT t.id, t.user_id AS "userId", u.email, t.last_used_at AS "lastUsedAt"
       FROM notetaker_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND t.expires_at > $2
         AND u.kind = 'candidate' AND u.deleted_at IS NULL`,
      [tokenHash, now],
    ),
  );
}

export async function touchToken(id: number, now: Date): Promise<void> {
  await sqlPool().query(
    'UPDATE notetaker_tokens SET last_used_at = $2, updated_at = $2 WHERE id = $1',
    [id, now],
  );
}

export async function listTokens(userId: number, now: Date) {
  const { rows } = await sqlPool().query<{
    id: number;
    deviceLabel: string;
    pairedAt: Date;
    lastUsedAt: Date | null;
    expiresAt: Date;
  }>(
    `SELECT id, device_label AS "deviceLabel", created_at AS "pairedAt",
            last_used_at AS "lastUsedAt", expires_at AS "expiresAt"
     FROM notetaker_tokens
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $2
     ORDER BY id DESC LIMIT 50`,
    [userId, now],
  );
  return rows;
}

export async function revokeToken(userId: number, id: number): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE notetaker_tokens SET revoked_at = now(), updated_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [id, userId],
  );
  return rowCount === 1;
}

export async function revokeAllTokens(userId: number): Promise<void> {
  await sqlPool().query('DELETE FROM notetaker_pairing_codes WHERE user_id = $1', [userId]);
  await sqlPool().query(
    `UPDATE notetaker_tokens SET revoked_at = now(), updated_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );
}

// --- sessions ----------------------------------------------------------------------

export type SessionStatus = 'recording' | 'processing' | 'ready' | 'failed' | 'deleting';
export type SummaryStatus = 'none' | 'pending' | 'ready' | 'failed' | 'skipped';

export interface SessionRow {
  id: number;
  userId: number;
  pitchId: number | null;
  /** A booked interview without a pitch. Never set together with one. */
  bookedInterviewId: number | null;
  mode: 'everyone' | 'mic_only';
  platform: Platform;
  chunkSeconds: number;
  startedAt: Date;
  endedAt: Date | null;
  finishReason: FinishReason | null;
  finishedAt: Date | null;
  status: SessionStatus;
  transcriptReadyAt: Date | null;
  noticeMode: ConsentRecord['noticeMode'];
  micOnlyBasis: ConsentRecord['micOnlyBasis'];
  confirmedAt: Date;
  noticeVersion: number;
  isNoticeCopied: boolean;
  consentReceivedAt: Date;
  employerPolicy: EmployerCheckRecord['result'];
  employerOverrideAt: Date | null;
  summaryStatus: SummaryStatus;
  summaryAttemptCount: number;
  thankYouText: string | null;
  source: Source;
  /** 'room': one microphone heard everybody. 'memo': the candidate alone, afterwards. */
  setting: Setting;
  /** What the candidate calls the other side. */
  othersName: string | null;
  /** Words or speakers were changed since the notes were written. */
  editedAt: Date | null;
}

const SESSION = `id, user_id AS "userId", pitch_id AS "pitchId",
  interview_id AS "bookedInterviewId", mode, platform,
  chunk_seconds AS "chunkSeconds", started_at AS "startedAt", ended_at AS "endedAt",
  finish_reason AS "finishReason", finished_at AS "finishedAt", status,
  transcript_ready_at AS "transcriptReadyAt", consent_notice_mode AS "noticeMode",
  mic_only_basis AS "micOnlyBasis",
  consent_confirmed_at AS "confirmedAt", consent_notice_version AS "noticeVersion",
  is_consent_notice_copied AS "isNoticeCopied", consent_received_at AS "consentReceivedAt",
  employer_policy AS "employerPolicy", employer_override_at AS "employerOverrideAt",
  summary_status AS "summaryStatus", summary_attempt_count AS "summaryAttemptCount",
  thank_you_text AS "thankYouText", source, setting, others_name AS "othersName",
  edited_at AS "editedAt"`;

export async function findByClientId(tx: Sql, userId: number, clientSessionId: string) {
  return first(
    await tx.query<{ id: number; status: SessionStatus }>(
      'SELECT id, status FROM notetaker_sessions WHERE user_id = $1 AND client_session_id = $2',
      [userId, clientSessionId],
    ),
  );
}

export async function insertSession(
  tx: Sql,
  row: {
    userId: number;
    pitchId: number | null;
    bookedInterviewId: number | null;
    request: CreateSessionRequest;
    source: Source;
    setting: Setting;
    employerPolicy: EmployerCheckRecord['result'];
    now: Date;
  },
): Promise<number> {
  const { request } = row;
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO notetaker_sessions (user_id, client_session_id, pitch_id, mode, platform,
       extension_version, chunk_seconds, started_at, consent_notice_mode, consent_confirmed_at,
       consent_notice_version, consent_notice_sha256, is_consent_notice_copied,
       consent_received_at, employer_result, employer_policy, employer_override_at, created_at,
       mic_only_basis, interview_id, source, setting)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $14, $18, $19, $20, $21)
     RETURNING id`,
    [
      row.userId,
      request.clientSessionId,
      row.pitchId,
      request.mode,
      request.platform,
      request.extensionVersion,
      request.chunkSeconds,
      request.startedAt,
      request.consent.noticeMode,
      request.consent.confirmedAt,
      request.consent.noticeVersion,
      request.consent.noticeTextSha256,
      request.consent.noticeCopied,
      row.now,
      request.employerCheck.result,
      row.employerPolicy,
      request.employerCheck.overrideConfirmedAt,
      request.consent.micOnlyBasis,
      row.bookedInterviewId,
      row.source,
      row.setting,
    ],
  );
  return (rows[0] as { id: number }).id;
}

/** Lock one recording. With `userId`, only that person's: anyone else's is the same as none. */
export async function lockSession(
  tx: Sql,
  id: number,
  userId?: number,
): Promise<SessionRow | null> {
  return first(
    await tx.query<SessionRow>(
      `SELECT ${SESSION} FROM notetaker_sessions
       WHERE id = $1 AND ($2::int IS NULL OR user_id = $2) FOR UPDATE`,
      [id, userId ?? null],
    ),
  );
}

export async function loadSession(id: number, userId?: number): Promise<SessionRow | null> {
  return first(
    await sqlPool().query<SessionRow>(
      `SELECT ${SESSION} FROM notetaker_sessions
       WHERE id = $1 AND ($2::int IS NULL OR user_id = $2) AND status <> 'deleting'`,
      [id, userId ?? null],
    ),
  );
}

export async function listSessions(
  userId: number,
  filter: { pitchId?: number } = {},
): Promise<SessionRow[]> {
  const { rows } = await sqlPool().query<SessionRow>(
    `SELECT ${SESSION} FROM notetaker_sessions
     WHERE user_id = $1 AND status <> 'deleting' AND ($2::int IS NULL OR pitch_id = $2)
     ORDER BY started_at DESC, id DESC LIMIT 200`,
    [userId, filter.pitchId ?? null],
  );
  return rows;
}

/** What a list says of each: the questions asked, and what comes next. */
export async function loadGists(
  ids: number[],
): Promise<Map<number, { asked: number; next: string | null }>> {
  if (ids.length === 0) return new Map();
  const { rows } = await sqlPool().query<{ id: number; asked: number; next: string | null }>(
    `SELECT notetaker_session_id AS id,
            (count(*) FILTER (WHERE kind = 'question'))::int AS asked,
            (array_agg(text ORDER BY id) FILTER (WHERE kind = 'next_step'))[1] AS next
     FROM notetaker_points WHERE notetaker_session_id = ANY($1::int[])
     GROUP BY notetaker_session_id`,
    [ids],
  );
  return new Map(rows.map(({ id, asked, next }) => [id, { asked, next }]));
}

/** A recording that was not deleted, or a browser that may still send one. */
export async function loadHasPlace(userId: number): Promise<boolean> {
  const { rows } = await sqlPool().query<{ has: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM notetaker_sessions WHERE user_id = $1 AND status <> 'deleting')
         OR EXISTS (SELECT 1 FROM notetaker_tokens
                    WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()) AS has`,
    [userId],
  );
  return rows[0]?.has ?? false;
}

export async function listSessionIdsOf(userId: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    'SELECT id FROM notetaker_sessions WHERE user_id = $1 ORDER BY id',
    [userId],
  );
  return rows.map((row) => row.id);
}

export async function closeSession(
  tx: Sql,
  id: number,
  ending: { endedAt: Date; reason: FinishReason; now: Date },
): Promise<void> {
  await tx.query(
    `UPDATE notetaker_sessions SET status = 'processing', ended_at = $2, finish_reason = $3,
            finished_at = $4, updated_at = now()
     WHERE id = $1 AND status = 'recording'`,
    [id, ending.endedAt, ending.reason, ending.now],
  );
}

export async function settleTranscript(
  tx: Sql,
  id: number,
  outcome: { status: 'ready' | 'failed'; summaryStatus: SummaryStatus; now: Date },
): Promise<void> {
  await tx.query(
    `UPDATE notetaker_sessions SET status = $2::text, summary_status = $3, updated_at = now(),
            transcript_ready_at = CASE WHEN $2::text = 'ready' THEN $4::timestamptz END
     WHERE id = $1 AND status = 'processing'`,
    [id, outcome.status, outcome.summaryStatus, outcome.now],
  );
}

/** Hide a recording and erase every word made from it. Its chunk rows still name the files. */
export async function emptySession(tx: Sql, id: number): Promise<void> {
  await tx.query('DELETE FROM notetaker_points WHERE notetaker_session_id = $1', [id]);
  await tx.query('DELETE FROM notetaker_segments WHERE notetaker_session_id = $1', [id]);
  await tx.query('DELETE FROM notetaker_marks WHERE notetaker_session_id = $1', [id]);
  await tx.query(
    `UPDATE notetaker_sessions SET status = 'deleting', summary_status = 'none',
            thank_you_text = NULL, others_name = NULL, updated_at = now() WHERE id = $1`,
    [id],
  );
}

export async function removeSessionRow(id: number): Promise<void> {
  // Chunk rows go with it.
  await sqlPool().query(`DELETE FROM notetaker_sessions WHERE id = $1 AND status = 'deleting'`, [
    id,
  ]);
}

// --- chunks ------------------------------------------------------------------------

export type ChunkStatus = 'uploading' | 'stored' | 'transcribed' | 'failed' | 'missing';
export type ChunkFailure = 'unreadable' | 'expired' | 'limit';

export interface ChunkRow {
  id: number;
  track: Track;
  seq: number;
  status: ChunkStatus;
  failure: ChunkFailure | null;
  sha256: string | null;
  byteSize: number | null;
  startMs: number | null;
  durationMs: number | null;
  storageKey: string | null;
  attemptCount: number;
}

const CHUNK = `id, track, seq, status, failure, sha256, byte_size AS "byteSize",
  start_ms AS "startMs", duration_ms AS "durationMs", storage_key AS "storageKey",
  attempt_count AS "attemptCount"`;

export async function loadChunk(
  tx: Sql,
  sessionId: number,
  track: Track,
  seq: number,
): Promise<ChunkRow | null> {
  return first(
    await tx.query<ChunkRow>(
      `SELECT ${CHUNK} FROM notetaker_chunks
       WHERE notetaker_session_id = $1 AND track = $2 AND seq = $3`,
      [sessionId, track, seq],
    ),
  );
}

export async function listChunks(tx: Sql, sessionId: number): Promise<ChunkRow[]> {
  const { rows } = await tx.query<ChunkRow>(
    `SELECT ${CHUNK} FROM notetaker_chunks WHERE notetaker_session_id = $1 ORDER BY seq, track DESC`,
    [sessionId],
  );
  return rows;
}

export async function insertChunk(
  tx: Sql,
  sessionId: number,
  chunk: { track: Track; seq: number; sha256: string; startMs: number; durationMs: number },
  byteSize: number,
  storageKey: string,
): Promise<void> {
  await tx.query(
    `INSERT INTO notetaker_chunks (notetaker_session_id, track, seq, status, sha256, byte_size,
       start_ms, duration_ms, storage_key)
     VALUES ($1, $2, $3, 'uploading', $4, $5, $6, $7, $8)`,
    [
      sessionId,
      chunk.track,
      chunk.seq,
      chunk.sha256,
      byteSize,
      chunk.startMs,
      chunk.durationMs,
      storageKey,
    ],
  );
}

export async function confirmChunk(tx: Sql, id: number, now: Date): Promise<void> {
  await tx.query(
    `WITH chunk AS (
       UPDATE notetaker_chunks SET status = 'stored', updated_at = now()
       WHERE id = $1 RETURNING notetaker_session_id)
     UPDATE notetaker_sessions SET last_chunk_at = $2, updated_at = now()
     WHERE id = (SELECT notetaker_session_id FROM chunk)`,
    [id, now],
  );
}

export async function removeChunkRow(tx: Sql, id: number): Promise<void> {
  await tx.query('DELETE FROM notetaker_chunks WHERE id = $1', [id]);
}

/** Numbers that never arrived, and pieces whose upload was never confirmed. */
export async function insertMissingChunks(
  tx: Sql,
  sessionId: number,
  places: { track: Track; seq: number }[],
): Promise<void> {
  await tx.query(
    `UPDATE notetaker_chunks SET status = 'missing', updated_at = now()
     WHERE notetaker_session_id = $1 AND status = 'uploading'`,
    [sessionId],
  );
  await tx.query(
    `INSERT INTO notetaker_chunks (notetaker_session_id, track, seq, status)
     SELECT $1, place.track, place.seq, 'missing'
     FROM unnest($2::varchar[], $3::smallint[]) AS place (track, seq)`,
    [sessionId, places.map((place) => place.track), places.map((place) => place.seq)],
  );
}

export async function storedBytesOf(tx: Sql, userId: number): Promise<number> {
  const row = first(
    await tx.query<{ n: string }>(
      `SELECT COALESCE(sum(c.byte_size), 0) AS n
       FROM notetaker_chunks c JOIN notetaker_sessions s ON s.id = c.notetaker_session_id
       WHERE s.user_id = $1 AND c.storage_key IS NOT NULL`,
      [userId],
    ),
  );
  return Number(row?.n ?? 0);
}

export async function storageKeysOf(sessionId: number): Promise<string[]> {
  const { rows } = await sqlPool().query<{ key: string }>(
    `SELECT storage_key AS key FROM notetaker_chunks
     WHERE notetaker_session_id = $1 AND storage_key IS NOT NULL`,
    [sessionId],
  );
  return rows.map((row) => row.key);
}

// --- writing up --------------------------------------------------------------------

export interface ClaimedChunk extends ChunkRow {
  userId: number;
}

/**
 * Take the next piece that needs writing up. `claimed_at` holds it: another run leaves it
 * alone until the hold is old enough that its worker must have died.
 */
export async function claimChunk(
  tx: Sql,
  sessionId: number,
  now: Date,
  staleBefore: Date,
): Promise<ClaimedChunk | null> {
  return first(
    await tx.query<ClaimedChunk>(
      `WITH next AS (
         SELECT c.id, s.user_id FROM notetaker_chunks c
         JOIN notetaker_sessions s ON s.id = c.notetaker_session_id
         WHERE c.notetaker_session_id = $1 AND s.status = 'processing' AND c.status = 'stored'
           AND (c.claimed_at IS NULL OR c.claimed_at < $3)
         ORDER BY c.attempt_count, c.seq, c.track DESC LIMIT 1
         FOR UPDATE OF c SKIP LOCKED)
       UPDATE notetaker_chunks SET claimed_at = $2, updated_at = now()
       FROM next WHERE notetaker_chunks.id = next.id
       RETURNING next.user_id AS "userId", ${CHUNK.replace(/^id/, 'notetaker_chunks.id')}`,
      [sessionId, now, staleBefore],
    ),
  );
}

/** Let go of a piece. `isTry` counts it as one of its tries. */
export async function releaseChunk(id: number, isTry: boolean, tx: Sql = sqlPool()): Promise<void> {
  await tx.query(
    `UPDATE notetaker_chunks SET claimed_at = NULL, updated_at = now(),
            attempt_count = attempt_count + $2
     WHERE id = $1 AND status = 'stored'`,
    [id, isTry ? 1 : 0],
  );
}

export async function failChunk(tx: Sql, id: number, failure: ChunkFailure): Promise<void> {
  await tx.query(
    `UPDATE notetaker_chunks SET status = 'failed', failure = $2, claimed_at = NULL,
            updated_at = now()
     WHERE id = $1 AND status IN ('uploading', 'stored')`,
    [id, failure],
  );
}

/** Mark a piece as written up. False when it already was, or is gone. */
export async function markTranscribed(tx: Sql, id: number): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE notetaker_chunks SET status = 'transcribed', claimed_at = NULL, updated_at = now()
     WHERE id = $1 AND status = 'stored'`,
    [id],
  );
  return rowCount === 1;
}

/** The file is gone: forget its name. */
export async function forgetFile(id: number): Promise<void> {
  await sqlPool().query(
    'UPDATE notetaker_chunks SET storage_key = NULL, updated_at = now() WHERE id = $1',
    [id],
  );
}

export async function insertSegments(
  tx: Sql,
  sessionId: number,
  chunk: { id: number; track: Track },
  segments: { startMs: number; endMs: number; text: string; isUncertain: boolean }[],
): Promise<void> {
  await tx.query(
    `INSERT INTO notetaker_segments
       (notetaker_session_id, notetaker_chunk_id, track, start_ms, end_ms, text, is_uncertain)
     SELECT $1, $2, $3, s.start_ms, s.end_ms, s.text, s.is_uncertain
     FROM unnest($4::int[], $5::int[], $6::text[], $7::boolean[])
       AS s (start_ms, end_ms, text, is_uncertain)`,
    [
      sessionId,
      chunk.id,
      chunk.track,
      segments.map((segment) => segment.startMs),
      segments.map((segment) => segment.endMs),
      segments.map((segment) => segment.text),
      segments.map((segment) => segment.isUncertain),
    ],
  );
}

export interface SegmentRow {
  id: number;
  track: Track;
  startMs: number;
  endMs: number;
  text: string;
  /** No clear speech was found at this moment: shown as such, never used for notes. */
  isUncertain: boolean;
  /** Said by the candidate, on the transcript. Empty: the track says which side it was. */
  side?: 'you' | 'others' | null;
  speakerName?: string | null;
  isCorrected?: boolean;
  /** One microphone heard everybody, so its track says nothing about who spoke. */
  isRoom?: boolean;
}

export async function listSegments(sessionId: number, tx: Sql = sqlPool()): Promise<SegmentRow[]> {
  const { rows } = await tx.query<SegmentRow>(
    `SELECT g.id, g.track, g.start_ms AS "startMs", g.end_ms AS "endMs", g.text,
            g.is_uncertain AS "isUncertain", g.side, g.speaker_name AS "speakerName",
            g.is_corrected AS "isCorrected", s.setting = 'room' AS "isRoom"
     FROM notetaker_segments g JOIN notetaker_sessions s ON s.id = g.notetaker_session_id
     WHERE g.notetaker_session_id = $1 ORDER BY g.start_ms, g.id`,
    [sessionId],
  );
  return rows;
}

/** One use, taken back when the AI could not be reached. */
export async function takeUsage(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  amount: number,
  now: Date,
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO notetaker_usage (user_id, kind, amount, created_at)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [userId, kind, amount, now],
  );
  return (rows[0] as { id: number }).id;
}

/** Charge what the recording really holds, never less than was already taken for it. */
export async function raiseUsage(tx: Sql, id: number, amount: number): Promise<void> {
  await tx.query('UPDATE notetaker_usage SET amount = GREATEST(amount, $2) WHERE id = $1', [
    id,
    amount,
  ]);
}

export async function returnUsage(id: number): Promise<void> {
  await sqlPool().query('DELETE FROM notetaker_usage WHERE id = $1', [id]);
}

// --- notes -------------------------------------------------------------------------

export type PointKind =
  | 'question'
  | 'answer'
  | 'role'
  | 'team'
  | 'pay'
  | 'process'
  | 'next_step'
  | 'follow_up'
  | 'went_well'
  | 'prepare'
  | 'practice';

export interface PointInput {
  kind: PointKind;
  text: string;
  /** Words from the transcript this rests on, and when they were said. */
  quote: string;
  quoteAtMs: number;
  answer: { text: string; quote: string; atMs: number } | null;
  /** The day the quote names, 'YYYY-MM-DD'. */
  dueOn?: string | null;
}

export async function saveNotes(
  tx: Sql,
  sessionId: number,
  points: PointInput[],
  thankYouText: string | null,
): Promise<void> {
  await tx.query('DELETE FROM notetaker_points WHERE notetaker_session_id = $1', [sessionId]);
  for (const [position, point] of points.entries()) {
    await tx.query(
      `INSERT INTO notetaker_points (notetaker_session_id, kind, position, text, quote,
         quote_at_ms, answer_text, answer_quote, answer_at_ms, due_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        sessionId,
        point.kind,
        position,
        point.text,
        point.quote,
        point.quoteAtMs,
        point.answer?.text ?? null,
        point.answer?.quote ?? null,
        point.answer?.atMs ?? null,
        point.dueOn ?? null,
      ],
    );
  }
  await tx.query(
    `UPDATE notetaker_sessions SET summary_status = 'ready', thank_you_text = $2,
            edited_at = NULL, updated_at = now() WHERE id = $1`,
    [sessionId, thankYouText],
  );
}

export async function listPoints(sessionId: number): Promise<PointInput[]> {
  const { rows } = await sqlPool().query<
    Omit<PointInput, 'answer'> & {
      answerText: string | null;
      answerQuote: string | null;
      answerAtMs: number | null;
    }
  >(
    `SELECT kind, text, quote, quote_at_ms AS "quoteAtMs", answer_text AS "answerText",
            answer_quote AS "answerQuote", answer_at_ms AS "answerAtMs",
            to_char(due_on, 'YYYY-MM-DD') AS "dueOn"
     FROM notetaker_points WHERE notetaker_session_id = $1 ORDER BY position`,
    [sessionId],
  );
  return rows.map(({ answerText, answerQuote, answerAtMs, ...row }) => ({
    ...row,
    answer:
      answerText !== null && answerQuote !== null && answerAtMs !== null
        ? { text: answerText, quote: answerQuote, atMs: answerAtMs }
        : null,
  }));
}

export async function setSummaryStatus(
  tx: Sql,
  sessionId: number,
  status: SummaryStatus,
): Promise<void> {
  await tx.query(
    'UPDATE notetaker_sessions SET summary_status = $2, updated_at = now() WHERE id = $1',
    [sessionId, status],
  );
}

/** Set the count of tries at the notes: one more, one taken back, or a new start. */
export async function setSummaryAttempts(tx: Sql, sessionId: number, count: number): Promise<void> {
  await tx.query('UPDATE notetaker_sessions SET summary_attempt_count = $2 WHERE id = $1', [
    sessionId,
    Math.max(0, count),
  ]);
}

/** When a use of this kind will have aged out of the period, so that one more is allowed. */
export async function usageFreeAt(
  tx: Sql,
  userId: number,
  kind: UsageKind,
  limit: number,
  period: { now: Date; ms: number },
): Promise<Date | null> {
  const row = first(
    await tx.query<{ at: Date }>(
      `SELECT created_at AS at FROM notetaker_usage
       WHERE user_id = $1 AND kind = $2 AND created_at > $3
       ORDER BY created_at DESC OFFSET $4 LIMIT 1`,
      [userId, kind, new Date(period.now.getTime() - period.ms), limit - 1],
    ),
  );
  return row && new Date(row.at.getTime() + period.ms);
}

// --- what the candidate changes and adds -------------------------------------------

export interface MarkRow {
  id: number;
  atMs: number | null;
  text: string;
  createdAt: Date;
}

export async function listMarks(sessionId: number): Promise<MarkRow[]> {
  const { rows } = await sqlPool().query<MarkRow>(
    `SELECT id, at_ms AS "atMs", text, created_at AS "createdAt" FROM notetaker_marks
     WHERE notetaker_session_id = $1 ORDER BY at_ms NULLS LAST, id`,
    [sessionId],
  );
  return rows;
}

export async function countMarks(tx: Sql, sessionId: number): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM notetaker_marks WHERE notetaker_session_id = $1',
    [sessionId],
  );
  return rows[0]?.n ?? 0;
}

export async function insertMark(tx: Sql, sessionId: number, mark: MarkInput): Promise<void> {
  await tx.query(
    `INSERT INTO notetaker_marks (notetaker_session_id, client_mark_id, at_ms, text)
     VALUES ($1, $2, $3, $4) ON CONFLICT (notetaker_session_id, client_mark_id) DO NOTHING`,
    [sessionId, mark.clientMarkId, mark.atMs, mark.text],
  );
}

export async function removeMark(tx: Sql, sessionId: number, markId: number): Promise<void> {
  await tx.query('DELETE FROM notetaker_marks WHERE notetaker_session_id = $1 AND id = $2', [
    sessionId,
    markId,
  ]);
}

/** Put the words of one sentence right. What a person typed is no longer uncertain. */
export async function changeWords(
  tx: Sql,
  sessionId: number,
  segmentId: number,
  text: string,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE notetaker_segments SET text = $3, is_corrected = true, is_uncertain = false,
            updated_at = now()
     WHERE notetaker_session_id = $1 AND id = $2 AND text <> $3`,
    [sessionId, segmentId, text],
  );
  return rowCount === 1;
}

export async function changeSpeaker(
  tx: Sql,
  sessionId: number,
  segmentIds: number[],
  speaker: { side: 'you' | 'others'; name: string | null },
): Promise<void> {
  await tx.query(
    `UPDATE notetaker_segments SET side = $3, speaker_name = $4, updated_at = now()
     WHERE notetaker_session_id = $1 AND id = ANY($2::int[])`,
    [sessionId, segmentIds, speaker.side, speaker.name],
  );
}

export async function setOthersName(tx: Sql, sessionId: number, name: string | null) {
  await tx.query(
    'UPDATE notetaker_sessions SET others_name = $2, updated_at = now() WHERE id = $1',
    [sessionId, name],
  );
}

export async function markEdited(tx: Sql, sessionId: number, now: Date): Promise<void> {
  await tx.query('UPDATE notetaker_sessions SET edited_at = $2, updated_at = $2 WHERE id = $1', [
    sessionId,
    now,
  ]);
}

export async function linkSession(
  tx: Sql,
  sessionId: number,
  link: { pitchId: number | null; bookedInterviewId: number | null },
): Promise<void> {
  await tx.query(
    `UPDATE notetaker_sessions SET pitch_id = $2, interview_id = $3, updated_at = now()
     WHERE id = $1`,
    [sessionId, link.pitchId, link.bookedInterviewId],
  );
}

export interface FoundRow {
  sessionId: number;
  source: 'said' | 'note' | 'mark';
  atMs: number | null;
  text: string;
  side: 'You' | 'Others' | null;
}

/** Every place in a person's own notes that holds these words, the newest interview first. */
export async function findWords(userId: number, words: string, limit: number): Promise<FoundRow[]> {
  const like = `%${words.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  const { rows } = await sqlPool().query<FoundRow>(
    `WITH own AS (
       SELECT id, setting, started_at FROM notetaker_sessions
       WHERE user_id = $1 AND status = 'ready')
     SELECT f.session_id AS "sessionId", f.source, f.at_ms AS "atMs", f.text, f.side
     FROM (
       SELECT p.notetaker_session_id AS session_id, 'note' AS source, p.quote_at_ms AS at_ms,
              p.text, NULL AS side, 1 AS rank
       FROM notetaker_points p JOIN own ON own.id = p.notetaker_session_id
       WHERE p.text ILIKE $2 OR p.answer_text ILIKE $2
       UNION ALL
       SELECT m.notetaker_session_id, 'mark', m.at_ms, m.text, NULL, 2
       FROM notetaker_marks m JOIN own ON own.id = m.notetaker_session_id
       WHERE m.text ILIKE $2
       UNION ALL
       SELECT g.notetaker_session_id, 'said', g.start_ms, g.text,
              CASE WHEN g.side = 'you' THEN 'You' WHEN g.side = 'others' OR g.track = 'tab'
                   THEN 'Others' WHEN own.setting = 'room' THEN NULL ELSE 'You' END, 3
       FROM notetaker_segments g JOIN own ON own.id = g.notetaker_session_id
       WHERE g.text ILIKE $2 AND NOT g.is_uncertain
     ) f JOIN own ON own.id = f.session_id
     ORDER BY own.started_at DESC, f.rank, f.at_ms NULLS LAST LIMIT $3`,
    [userId, like, limit],
  );
  return rows;
}

interface AskedRow {
  sessionId: number;
  pitchId: number | null;
  bookedInterviewId: number | null;
  startedAt: Date;
  atMs: number;
  text: string;
}

/** The questions people were really asked, the newest first. */
export async function listAsked(userId: number, limit: number): Promise<AskedRow[]> {
  const { rows } = await sqlPool().query<AskedRow>(
    `SELECT s.id AS "sessionId", s.pitch_id AS "pitchId", s.interview_id AS "bookedInterviewId",
            s.started_at AS "startedAt", p.quote_at_ms AS "atMs", p.text
     FROM notetaker_points p JOIN notetaker_sessions s ON s.id = p.notetaker_session_id
     WHERE s.user_id = $1 AND s.status = 'ready' AND p.kind = 'question'
     ORDER BY s.started_at DESC, p.position LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

// --- upkeep ------------------------------------------------------------------------

const BATCH = 200;
const ids = async (text: string, values: unknown[]): Promise<number[]> => {
  const { rows } = await sqlPool().query<{ id: number }>(`${text} LIMIT ${BATCH}`, values);
  return rows.map((row) => row.id);
};

export const listIdle = (before: Date) =>
  ids(
    `SELECT id FROM notetaker_sessions
     WHERE status = 'recording' AND COALESCE(last_chunk_at, created_at) < $1 ORDER BY id`,
    [before],
  );

export const listProcessing = (finishedBefore: Date) =>
  ids(
    `SELECT id FROM notetaker_sessions
     WHERE status = 'processing' AND finished_at < $1 ORDER BY id`,
    [finishedBefore],
  );

export const listDeleting = () =>
  ids(`SELECT id FROM notetaker_sessions WHERE status = 'deleting' ORDER BY id`, []);

export const listPendingSummaries = () =>
  ids(
    `SELECT id FROM notetaker_sessions
     WHERE status = 'ready' AND summary_status = 'pending' ORDER BY id`,
    [],
  );

/** Notes that have waited this long will not come: say so, with a "try again". */
export async function giveUpSummaries(waitingSince: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE notetaker_sessions SET summary_status = 'failed', updated_at = now()
     WHERE status = 'ready' AND summary_status = 'pending' AND updated_at < $1`,
    [waitingSince],
  );
}

export async function expireChunksOf(tx: Sql, sessionId: number): Promise<void> {
  await tx.query(
    `UPDATE notetaker_chunks SET status = 'failed', failure = 'expired', claimed_at = NULL,
            updated_at = now()
     WHERE notetaker_session_id = $1 AND status IN ('uploading', 'stored')`,
    [sessionId],
  );
}

export async function expireOldAudio(before: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE notetaker_chunks SET status = 'failed', failure = 'expired', claimed_at = NULL,
            updated_at = now()
     WHERE storage_key IS NOT NULL AND status IN ('uploading', 'stored') AND created_at < $1`,
    [before],
  );
}

/** Files that nothing needs any more. */
export async function listLeftoverFiles(): Promise<{ id: number; key: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; key: string }>(
    `SELECT id, storage_key AS key FROM notetaker_chunks
     WHERE storage_key IS NOT NULL AND status IN ('transcribed', 'failed', 'missing')
     ORDER BY id LIMIT 2000`,
  );
  return rows;
}

/** Which of these files some record still names. */
export async function knownFiles(keys: string[]): Promise<Set<string>> {
  const { rows } = await sqlPool().query<{ key: string }>(
    'SELECT storage_key AS key FROM notetaker_chunks WHERE storage_key = ANY($1::text[])',
    [keys],
  );
  return new Set(rows.map((row) => row.key));
}

/** Recordings with audio still in storage after the time by which it had to be gone. */
export async function listOverdueAudio(cutoffs: {
  finished: Date;
  arrived: Date;
}): Promise<{ id: number; arrivedAt: Date; finishedAt: Date | null }[]> {
  const { rows } = await sqlPool().query<{ id: number; arrivedAt: Date; finishedAt: Date | null }>(
    `SELECT s.id, min(c.created_at) AS "arrivedAt", s.finished_at AS "finishedAt"
     FROM notetaker_sessions s JOIN notetaker_chunks c ON c.notetaker_session_id = s.id
     WHERE c.storage_key IS NOT NULL
     GROUP BY s.id HAVING s.finished_at < $1 OR min(c.created_at) < $2
     ORDER BY s.id LIMIT 1000`,
    [cutoffs.finished, cutoffs.arrived],
  );
  return rows;
}

export const listDeletedOwners = () =>
  ids(
    `SELECT DISTINCT u.id FROM users u
     WHERE u.deleted_at IS NOT NULL AND (
       EXISTS (SELECT 1 FROM notetaker_sessions s WHERE s.user_id = u.id)
       OR EXISTS (SELECT 1 FROM notetaker_tokens t WHERE t.user_id = u.id AND t.revoked_at IS NULL))
     ORDER BY u.id`,
    [],
  );

export async function purgeOldRecords(cutoffs: {
  now: Date;
  failures: Date;
  usage: Date;
  tokens: Date;
}): Promise<void> {
  const pool = sqlPool();
  await pool.query('DELETE FROM notetaker_pairing_codes WHERE expires_at < $1', [cutoffs.now]);
  await pool.query('DELETE FROM notetaker_pairing_failures WHERE created_at < $1', [
    cutoffs.failures,
  ]);
  await pool.query('DELETE FROM notetaker_usage WHERE created_at < $1', [cutoffs.usage]);
  await pool.query('DELETE FROM notetaker_tokens WHERE COALESCE(revoked_at, expires_at) < $1', [
    cutoffs.tokens,
  ]);
}

/** Every browser of an account, and a code on its way to one. Codes first: one being used is waited for. */
export async function endAllTokens(tx: Sql, userId: number, now: Date): Promise<void> {
  await tx.query('DELETE FROM notetaker_pairing_codes WHERE user_id = $1', [userId]);
  await tx.query(
    `UPDATE notetaker_tokens SET revoked_at = $2, updated_at = $2
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId, now],
  );
}
