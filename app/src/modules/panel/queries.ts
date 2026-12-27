import { first, sqlPool, type Sql } from '@/lib/db/tx';

/** The only file that names the panel's tables, apart from `account.ts`. */

/** The candidate, by the name on the account or the confirmed profile. Null for anyone else. */
export async function loadCandidate(userId: number): Promise<{ name: string | null } | null> {
  return first(
    await sqlPool().query<{ name: string | null }>(
      `SELECT COALESCE(NULLIF(trim(u.display_name), ''), p.full_name) AS name
       FROM users u LEFT JOIN candidate_profiles p ON p.user_id = u.id AND p.deleted_at IS NULL
       WHERE u.id = $1 AND u.kind = 'candidate' AND u.deleted_at IS NULL LIMIT 1`,
      [userId],
    ),
  );
}

export async function putPairingCode(
  tx: Sql,
  userId: number,
  codeHash: string,
  expiresAt: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO panel_pairing_codes (user_id, code_hash, expires_at) VALUES ($1, $2, $3)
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
      `DELETE FROM panel_pairing_codes c USING users u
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
      `SELECT count(*)::int AS n FROM panel_pairing_failures WHERE ip_hash = $1 AND created_at > $2`,
      [ipHash, since],
    ),
  );
  return row?.n ?? 0;
}

export async function insertPairingFailure(tx: Sql, ipHash: string, now: Date): Promise<void> {
  await tx.query('INSERT INTO panel_pairing_failures (ip_hash, created_at) VALUES ($1, $2)', [
    ipHash,
    now,
  ]);
}

/** Records nobody needs any more: old wrong tries, used-up codes, tokens that stopped working. */
export async function purgeOld(cutoffs: { now: Date; failures: Date; tokens: Date }) {
  const pool = sqlPool();
  await pool.query('DELETE FROM panel_pairing_codes WHERE expires_at < $1', [cutoffs.now]);
  await pool.query('DELETE FROM panel_pairing_failures WHERE created_at < $1', [cutoffs.failures]);
  await pool.query('DELETE FROM panel_tokens WHERE COALESCE(revoked_at, expires_at) < $1', [
    cutoffs.tokens,
  ]);
}

export async function insertToken(
  tx: Sql,
  row: { userId: number; tokenHash: string; deviceLabel: string; expiresAt: Date },
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO panel_tokens (user_id, token_hash, device_label, expires_at)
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
       FROM panel_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND t.expires_at > $2
         AND u.kind = 'candidate' AND u.deleted_at IS NULL`,
      [tokenHash, now],
    ),
  );
}

export async function touchToken(id: number, now: Date): Promise<void> {
  await sqlPool().query(
    'UPDATE panel_tokens SET last_used_at = $2, updated_at = $2 WHERE id = $1',
    [id, now],
  );
}

export interface PanelBrowser {
  id: number;
  /** From the browser: untrusted text. */
  deviceLabel: string;
  pairedAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
}

export async function listTokens(userId: number, now: Date): Promise<PanelBrowser[]> {
  const { rows } = await sqlPool().query<PanelBrowser>(
    `SELECT id, device_label AS "deviceLabel", created_at AS "pairedAt",
            last_used_at AS "lastUsedAt", expires_at AS "expiresAt"
     FROM panel_tokens
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $2
     ORDER BY id DESC LIMIT 50`,
    [userId, now],
  );
  return rows;
}

export async function revokeToken(userId: number, id: number): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE panel_tokens SET revoked_at = now(), updated_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [id, userId],
  );
  return rowCount === 1;
}
