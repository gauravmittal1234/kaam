import { first, inSqlTransaction, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { redirectHost } from './clients';
import {
  ACTIVITY_SHOWN,
  type ActivityView,
  type CallOutcome,
  type ConnectionView,
} from './constants';
import { endGrant, LIVE_GRANT } from './oauth';

/** The connected apps and recent calls, for the person's own screen. */

export async function listConnections(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<ConnectionView[]> {
  const { rows } = await sqlPool().query<{
    id: number;
    name: string;
    redirect_uri: string;
    can_draft: boolean;
    created_at: Date;
    last_used_at: Date | null;
  }>(
    `SELECT g.id, a.name, c.redirect_uri, g.can_draft, g.created_at, g.last_used_at
       FROM oauth_grants g
       JOIN oauth_clients a ON a.id = g.oauth_client_id
       JOIN oauth_codes c ON c.oauth_grant_id = g.id
      WHERE g.user_id = $1 AND ${LIVE_GRANT}
      ORDER BY g.created_at DESC, g.id DESC`,
    [userId, now],
  );
  return rows.map((row) => ({
    connectionId: row.id,
    name: row.name,
    returnsTo: redirectHost(row.redirect_uri) ?? 'an app on your computer',
    canDraft: row.can_draft,
    connectedAt: row.created_at,
    lastUsedAt: row.last_used_at,
  }));
}

/** End one of the caller's own connections. Anyone else's is the same as none. */
export async function removeConnection(
  userId: number,
  connectionId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await inSqlTransaction(async (tx) => {
    const row = first(
      await tx.query<{ id: number }>(
        'SELECT id FROM oauth_grants WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [connectionId, userId],
      ),
    );
    if (!row) throw errors.notFound('That connection was not found.');
    await endGrant(tx, { id: row.id, userId }, 'removed', now);
  });
}

/** End them all, with what was approved and not collected yet. For an account taken back. */
export async function endAllConnections(tx: Sql, userId: number, now: Date): Promise<void> {
  // Codes first: one being exchanged this moment is waited for, and its connection found below.
  await tx.query('DELETE FROM oauth_codes WHERE user_id = $1', [userId]);
  const { rows } = await tx.query<{ id: number }>(
    'SELECT id FROM oauth_grants WHERE user_id = $1 AND revoked_at IS NULL FOR UPDATE',
    [userId],
  );
  for (const { id } of rows) await endGrant(tx, { id, userId }, 'removed', now);
}

const HREF: Record<string, (id: number) => string> = {
  role: (id) => `/matches/${id}`,
  pitch: (id) => `/pitches/${id}`,
  tracker: (id) => `/tracker/${id}`,
  conversation: (id) => `/messages/${id}`,
};

/** The newest calls the person's assistants made. */
export async function listActivity(userId: number): Promise<ActivityView[]> {
  const { rows } = await sqlPool().query<{
    id: number;
    created_at: Date;
    name: string;
    tool: string;
    outcome: CallOutcome;
    record_type: string | null;
    record_ids: number[];
  }>(
    `SELECT l.id, l.created_at, a.name, l.tool, l.outcome, l.record_type, l.record_ids
       FROM assistant_calls l
       JOIN oauth_grants g ON g.id = l.oauth_grant_id
       JOIN oauth_clients a ON a.id = g.oauth_client_id
      WHERE l.user_id = $1
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ${ACTIVITY_SHOWN}`,
    [userId],
  );
  return rows.map((row) => {
    const [only, ...more] = row.record_ids;
    const link = row.record_type ? HREF[row.record_type] : undefined;
    return {
      id: row.id,
      at: row.created_at,
      appName: row.name,
      tool: row.tool,
      outcome: row.outcome,
      href: row.outcome === 'ok' && link && only && more.length === 0 ? link(only) : null,
    };
  });
}
