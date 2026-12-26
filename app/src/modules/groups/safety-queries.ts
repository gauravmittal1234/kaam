import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { ACTIVE_MEMBER, LIVE_GROUP } from './queries';

/** Database access for reports, takedowns and the purge of removed content. */

export async function countReportsSince(tx: Sql, userId: number, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM group_reports WHERE reporter_user_id = $1 AND created_at > $2',
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

/** A current member of a live group by membership id alone. The caller checks they share the group. */
export async function loadMemberAnywhere(
  tx: Sql,
  memberId: number,
): Promise<{ groupId: number; userId: number } | null> {
  return first(
    await tx.query<{ groupId: number; userId: number }>(
      `SELECT m.group_id AS "groupId", m.user_id AS "userId"
       FROM group_members m JOIN groups g ON g.id = m.group_id AND ${LIVE_GROUP}
       WHERE m.id = $1 AND ${ACTIVE_MEMBER}`,
      [memberId],
    ),
  );
}

export interface NewReport {
  groupId: number;
  reporterUserId: number;
  targetKind: 'post' | 'comment' | 'member';
  postId: number | null;
  commentId: number | null;
  memberUserId: number | null;
  category: string;
  details: string | null;
  priority: number;
  ackDueAt: Date;
  dueAt: Date;
}

export async function insertReport(tx: Sql, report: NewReport, now: Date): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_reports (group_id, reporter_user_id, target_kind, post_id, comment_id,
         member_user_id, category, details, priority, ack_due_at, due_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [
        report.groupId,
        report.reporterUserId,
        report.targetKind,
        report.postId,
        report.commentId,
        report.memberUserId,
        report.category,
        report.details,
        report.priority,
        report.ackDueAt,
        report.dueAt,
        now,
      ],
    ),
  );
  return (row as { id: number }).id;
}

export interface GroupReportRow {
  reportId: number;
  targetKind: 'post' | 'comment' | 'member';
  /** A post id, a comment id, or a membership id; null when a reported member is no longer in the group. */
  targetId: number | null;
  /** The post to open: the reported post, or the post a reported comment is under. */
  postId: number | null;
  category: string;
  details: string | null;
  priority: number;
  createdAt: Date;
  dueAt: Date;
  excerpt: string;
  authorName: string;
  isAboutYou: boolean;
}

/** A group's open reports for its moderators. Who reported is never selected. */
export async function loadGroupReports(
  groupId: number,
  viewerUserId: number,
): Promise<GroupReportRow[]> {
  const { rows } = await sqlPool().query<GroupReportRow>(
    `SELECT r.id AS "reportId", r.target_kind AS "targetKind",
            COALESCE(r.post_id, r.comment_id, tm.id) AS "targetId",
            COALESCE(r.post_id, c.post_id) AS "postId",
            r.category, r.details, r.priority, r.created_at AS "createdAt", r.due_at AS "dueAt",
            left(COALESCE(p.body, c.body, ''), 300) AS excerpt,
            COALESCE(pr.display_name, 'Candidate') AS "authorName",
            (COALESCE(p.author_user_id, c.author_user_id, r.member_user_id) = $2) AS "isAboutYou"
     FROM group_reports r
     LEFT JOIN group_posts p ON p.id = r.post_id AND p.removed_at IS NULL
     LEFT JOIN group_comments c ON c.id = r.comment_id AND c.removed_at IS NULL
     LEFT JOIN group_members tm ON tm.group_id = r.group_id AND tm.user_id = r.member_user_id
       AND tm.left_at IS NULL AND tm.removed_at IS NULL
     LEFT JOIN group_profiles pr
       ON pr.user_id = COALESCE(p.author_user_id, c.author_user_id, r.member_user_id)
     WHERE r.group_id = $1 AND r.resolved_at IS NULL
     ORDER BY r.priority, r.created_at, r.id
     LIMIT 100`,
    [groupId, viewerUserId],
  );
  return rows;
}

export interface OpenReport {
  reportId: number;
  groupId: number;
  targetKind: 'post' | 'comment' | 'member';
  postId: number | null;
  commentId: number | null;
  memberUserId: number | null;
  category: string;
  priority: number;
  /** Whose words, or which member, the report is about. */
  subjectUserId: number | null;
}

export async function loadOpenReport(tx: Sql, reportId: number): Promise<OpenReport | null> {
  return first(
    await tx.query<OpenReport>(
      `SELECT r.id AS "reportId", r.group_id AS "groupId", r.target_kind AS "targetKind",
              r.post_id AS "postId", r.comment_id AS "commentId", r.member_user_id AS "memberUserId",
              r.category, r.priority,
              COALESCE(p.author_user_id, c.author_user_id, r.member_user_id) AS "subjectUserId"
       FROM group_reports r
       LEFT JOIN group_posts p ON p.id = r.post_id
       LEFT JOIN group_comments c ON c.id = r.comment_id
       WHERE r.id = $1 AND r.resolved_at IS NULL
       FOR UPDATE OF r`,
      [reportId],
    ),
  );
}

export type Resolution = 'content_removed' | 'member_removed' | 'no_action';
export interface Resolver {
  userId: number | null;
  staff: string | null;
  now: Date;
}

export async function resolveReportRow(
  tx: Sql,
  reportId: number,
  resolution: Resolution,
  by: Resolver,
): Promise<void> {
  await tx.query(
    `UPDATE group_reports
     SET resolved_at = $2, resolution = $3, resolved_by_user_id = $4, resolved_by_staff = $5, updated_at = now()
     WHERE id = $1 AND resolved_at IS NULL`,
    [reportId, by.now, resolution, by.userId, by.staff],
  );
}

/** Content has left every view: the open reports about it (and, for a post, about its comments) are closed. */
export async function closeReportsOnContent(
  tx: Sql,
  target: { postId: number } | { commentId: number },
  by: Resolver,
): Promise<void> {
  const where =
    'postId' in target
      ? `(post_id = $1 OR comment_id IN (SELECT id FROM group_comments WHERE post_id = $1))`
      : `comment_id = $1`;
  await tx.query(
    `UPDATE group_reports
     SET resolved_at = $2, resolution = 'content_removed', resolved_by_user_id = $3,
         resolved_by_staff = $4, updated_at = now()
     WHERE ${where} AND resolved_at IS NULL`,
    ['postId' in target ? target.postId : target.commentId, by.now, by.userId, by.staff],
  );
}

export async function closeReportsOnMember(
  tx: Sql,
  groupId: number,
  memberUserId: number,
  by: Resolver,
): Promise<void> {
  await tx.query(
    `UPDATE group_reports
     SET resolved_at = $3, resolution = 'member_removed', resolved_by_user_id = $4,
         resolved_by_staff = $5, updated_at = now()
     WHERE group_id = $1 AND member_user_id = $2 AND resolved_at IS NULL`,
    [groupId, memberUserId, by.now, by.userId, by.staff],
  );
}

// --- the platform's side ---------------------------------------------------------

export interface QueueRow {
  reportId: number;
  groupId: number;
  targetKind: 'post' | 'comment' | 'member';
  category: string;
  priority: number;
  createdAt: Date;
  ackDueAt: Date;
  dueAt: Date;
  acknowledgedAt: Date | null;
  isAckOverdue: boolean;
  isOverdue: boolean;
}

/** Every open report, the two- and three-hour kinds first, oldest first within a priority. */
export async function loadQueue(now: Date, limit: number): Promise<QueueRow[]> {
  const { rows } = await sqlPool().query<QueueRow>(
    `SELECT id AS "reportId", group_id AS "groupId", target_kind AS "targetKind", category, priority,
            created_at AS "createdAt", ack_due_at AS "ackDueAt", due_at AS "dueAt",
            acknowledged_at AS "acknowledgedAt",
            (acknowledged_at IS NULL AND ack_due_at < $1) AS "isAckOverdue",
            (due_at < $1) AS "isOverdue"
     FROM group_reports
     WHERE resolved_at IS NULL
     ORDER BY priority, created_at, id
     LIMIT $2`,
    [now, limit],
  );
  return rows;
}

export async function acknowledge(reportId: number, staff: string, now: Date): Promise<number> {
  const result = await sqlPool().query(
    `UPDATE group_reports
     SET acknowledged_at = COALESCE(acknowledged_at, $2),
         acknowledged_by = COALESCE(acknowledged_by, $3), updated_at = now()
     WHERE id = $1`,
    [reportId, now, staff],
  );
  return result.rowCount ?? 0;
}

/** A post or comment by id whatever its state, for a takedown. */
export async function loadContentForTakedown(
  tx: Sql,
  kind: 'post' | 'comment',
  id: number,
): Promise<{ groupId: number; isRemoved: boolean } | null> {
  const table = kind === 'post' ? 'group_posts' : 'group_comments';
  return first(
    await tx.query<{ groupId: number; isRemoved: boolean }>(
      `SELECT group_id AS "groupId", (removed_at IS NOT NULL) AS "isRemoved"
       FROM ${table} WHERE id = $1 FOR UPDATE`,
      [id],
    ),
  );
}

export async function groupExists(tx: Sql, groupId: number): Promise<boolean> {
  return (
    first(await tx.query('SELECT id FROM groups WHERE id = $1 FOR UPDATE', [groupId])) !== null
  );
}

export async function markGroupTakenDown(tx: Sql, groupId: number, now: Date): Promise<void> {
  await tx.query(
    `UPDATE groups SET taken_down_at = COALESCE(taken_down_at, $2), updated_at = now() WHERE id = $1`,
    [groupId, now],
  );
}

export interface NewTakedown {
  groupId: number;
  targetKind: 'post' | 'comment' | 'group';
  postId: number | null;
  commentId: number | null;
  reasonCode: string;
  reference: string | null;
  actorLabel: string;
  reportId: number | null;
  receivedAt: Date;
}

export async function insertTakedown(tx: Sql, takedown: NewTakedown, now: Date): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_takedowns (group_id, target_kind, post_id, comment_id, reason_code,
         reference, actor_label, report_id, received_at, acted_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING id`,
      [
        takedown.groupId,
        takedown.targetKind,
        takedown.postId,
        takedown.commentId,
        takedown.reasonCode,
        takedown.reference,
        takedown.actorLabel,
        takedown.reportId,
        takedown.receivedAt,
        now,
      ],
    ),
  );
  return (row as { id: number }).id;
}

export async function reportBelongsTo(
  tx: Sql,
  reportId: number,
  groupId: number,
): Promise<boolean> {
  return (
    first(
      await tx.query('SELECT id FROM group_reports WHERE id = $1 AND group_id = $2', [
        reportId,
        groupId,
      ]),
    ) !== null
  );
}

/**
 * Blank removed text whose keeping time is over, and the reporter's words on reports
 * about it (and on member reports closed that long ago). The rows stay: that something
 * was removed, when, by whom and why remains on record.
 */
export async function purge(
  now: Date,
  memberReportsClosedBefore: Date,
  batch: number,
): Promise<{ posts: number; comments: number; reports: number }> {
  const pool = sqlPool();
  const posts = await pool.query<{ id: number }>(
    `UPDATE group_posts SET body = '', purged_at = $1, updated_at = now()
     WHERE id IN (SELECT id FROM group_posts
                  WHERE purge_after IS NOT NULL AND purged_at IS NULL AND purge_after <= $1
                  ORDER BY purge_after LIMIT $2)
     RETURNING id`,
    [now, batch],
  );
  const comments = await pool.query<{ id: number }>(
    `UPDATE group_comments SET body = '', purged_at = $1, updated_at = now()
     WHERE id IN (SELECT id FROM group_comments
                  WHERE purge_after IS NOT NULL AND purged_at IS NULL AND purge_after <= $1
                  ORDER BY purge_after LIMIT $2)
     RETURNING id`,
    [now, batch],
  );
  const reports = await pool.query(
    `UPDATE group_reports r SET details = NULL, updated_at = now()
     WHERE r.details IS NOT NULL
       AND (EXISTS (SELECT 1 FROM group_posts p WHERE p.id = r.post_id AND p.purged_at IS NOT NULL)
         OR EXISTS (SELECT 1 FROM group_comments c WHERE c.id = r.comment_id AND c.purged_at IS NOT NULL)
         OR (r.target_kind = 'member' AND r.resolved_at IS NOT NULL AND r.resolved_at <= $1))`,
    [memberReportsClosedBefore],
  );
  return {
    posts: posts.rowCount ?? 0,
    comments: comments.rowCount ?? 0,
    reports: reports.rowCount ?? 0,
  };
}
