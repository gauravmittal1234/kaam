import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { ACTIVE_MEMBER, LIVE_GROUP } from './queries';

/** Database access for what only a search party has: the weekly count's switch, and pages to read. */

export async function loadCountSwitches(
  groupId: number,
): Promise<{ memberId: number; userId: number; isShown: boolean }[]> {
  const { rows } = await sqlPool().query<{ memberId: number; userId: number; isShown: boolean }>(
    `SELECT m.id AS "memberId", m.user_id AS "userId", m.is_count_shown AS "isShown"
     FROM group_members m JOIN groups g ON g.id = m.group_id AND g.is_party AND ${LIVE_GROUP}
     WHERE m.group_id = $1 AND ${ACTIVE_MEMBER}`,
    [groupId],
  );
  return rows;
}

export async function setCountSwitch(tx: Sql, memberId: number, isShown: boolean): Promise<void> {
  await tx.query('UPDATE group_members SET is_count_shown = $2, updated_at = now() WHERE id = $1', [
    memberId,
    isShown,
  ]);
}

export interface PageReadRow {
  readId: number;
  ownerUserId: number;
  ownerMemberId: number;
  pitchId: number;
  createdAt: Date;
}

const READS = `SELECT r.id AS "readId", r.owner_user_id AS "ownerUserId", m.id AS "ownerMemberId",
    r.pitch_id AS "pitchId", r.created_at AS "createdAt"
  FROM group_page_reads r
  JOIN groups g ON g.id = r.group_id AND g.is_party AND ${LIVE_GROUP}
  JOIN group_members m ON m.group_id = r.group_id AND m.user_id = r.owner_user_id AND ${ACTIVE_MEMBER}
  WHERE r.group_id = $1`;

/** The pages members of one party shared with it, newest first. Only while the owner is in it. */
export async function loadPageReads(groupId: number, tx: Sql = sqlPool()): Promise<PageReadRow[]> {
  return (await tx.query<PageReadRow>(`${READS} ORDER BY r.created_at DESC, r.id DESC`, [groupId]))
    .rows;
}

export async function loadPageRead(groupId: number, readId: number): Promise<PageReadRow | null> {
  return first(await sqlPool().query<PageReadRow>(`${READS} AND r.id = $2`, [groupId, readId]));
}

export async function insertPageRead(
  tx: Sql,
  groupId: number,
  ownerUserId: number,
  pitchId: number,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO group_page_reads (group_id, owner_user_id, pitch_id, created_at)
     VALUES ($1, $2, $3, $4) ON CONFLICT (group_id, pitch_id) DO NOTHING`,
    [groupId, ownerUserId, pitchId, now],
  );
}

/** Only the owner's own. Zero rows for anybody else's, or one already stopped. */
export async function deletePageRead(ownerUserId: number, readId: number): Promise<number> {
  const result = await sqlPool().query(
    'DELETE FROM group_page_reads WHERE owner_user_id = $1 AND id = $2',
    [ownerUserId, readId],
  );
  return result.rowCount ?? 0;
}
