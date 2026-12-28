import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { REMOVED_CONTENT_KEPT_DAYS } from './constants';
import { handOver } from './hand-over';
import * as pq from './post-queries';
import * as q from './queries';
import {
  closeReceiptsOf,
  closeReportsOnContent,
  forgetReportWordsOfClosed,
} from './safety-queries';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A deleted account: the same as the person deleting each of their posts and comments and
 * then leaving every group. What was reported stays out of view for its 180 days.
 */
registerEraseStep('groups', async ({ userId, now }) => {
  const removal: pq.Removal = {
    by: 'author',
    byUserId: userId,
    reason: null,
    now,
    keepUntil: new Date(now.getTime() + REMOVED_CONTENT_KEPT_DAYS * DAY_MS),
    blankUnreported: true,
  };
  const pool = sqlPool();
  const list = async (table: 'group_posts' | 'group_comments') =>
    (
      await pool.query<{ id: number }>(
        `SELECT id FROM ${table} WHERE author_user_id = $1 AND removed_at IS NULL ORDER BY id`,
        [userId],
      )
    ).rows;
  const by = { userId, staff: null, now };
  for (const { id } of await list('group_posts')) {
    await inSqlTransaction(async (tx) => {
      await pq.removePost(tx, id, removal);
      await closeReportsOnContent(tx, { postId: id }, by);
    });
  }
  for (const { id } of await list('group_comments')) {
    await inSqlTransaction(async (tx) => {
      await pq.removeComment(tx, id, removal);
      await closeReportsOnContent(tx, { commentId: id }, by);
    });
  }
  const { rows: memberships } = await pool.query<{ groupId: number }>(
    `SELECT group_id AS "groupId" FROM group_members
     WHERE user_id = $1 AND left_at IS NULL AND removed_at IS NULL`,
    [userId],
  );
  for (const { groupId } of memberships) {
    await inSqlTransaction(async (tx) => {
      await lockKey(tx, `group:${groupId}`);
      const membership = await q.loadMembership(tx, userId, groupId, true);
      if (!membership?.isActive) return;
      await q.endMembership(tx, membership.memberId, { left: now });
      if (membership.role === 'owner') await handOver(tx, groupId, now);
    });
  }
  await closeReceiptsOf(userId, now);
  await forgetReportWordsOfClosed();
  await runForPerson(userId, [
    'DELETE FROM group_blocks WHERE blocker_user_id = $1 OR blocked_user_id = $1',
    'DELETE FROM group_page_reads WHERE owner_user_id = $1',
    'DELETE FROM group_profiles WHERE user_id = $1',
  ]);
});
