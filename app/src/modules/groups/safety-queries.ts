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
  /** The words reported, as they were at that moment. Null for a member. */
  reportedText: string | null;
  priority: number;
  ackDueAt: Date;
  dueAt: Date;
}

export async function insertReport(tx: Sql, report: NewReport, now: Date): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_reports (group_id, reporter_user_id, target_kind, post_id, comment_id,
         member_user_id, category, details, priority, ack_due_at, due_at, created_at, reported_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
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
        report.reportedText,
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
            left(COALESCE(r.reported_text, p.body, c.body, ''), 300) AS excerpt,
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

export type Resolution = 'content_removed' | 'member_removed' | 'group_closed' | 'no_action';
export interface Resolver {
  userId: number | null;
  staff: string | null;
  now: Date;
}

/** True when someone has reported this post and the report is not decided yet. */
export async function hasOpenReport(tx: Sql, postId: number): Promise<boolean> {
  return (
    first(
      await tx.query(
        'SELECT id FROM group_reports WHERE post_id = $1 AND resolved_at IS NULL LIMIT 1',
        [postId],
      ),
    ) !== null
  );
}

/**
 * Close the reports `where` picks; its own values start at $5. Someone in the
 * group closes them for the group only: a report of a two-hour kind stays in Rolish's
 * queue. Rolish's staff close them for Rolish too, those the group had already closed
 * included, without changing who closed them for the group.
 */
async function closeReports(
  tx: Sql,
  where: string,
  values: number[],
  resolution: Resolution,
  by: Resolver,
): Promise<number> {
  const result = await tx.query(
    `UPDATE group_reports
     SET resolved_by_user_id = CASE WHEN resolved_at IS NULL THEN $3 ELSE resolved_by_user_id END,
         resolved_by_staff = CASE WHEN resolved_at IS NULL THEN $4 ELSE resolved_by_staff END,
         resolved_at = COALESCE(resolved_at, $1),
         resolution = COALESCE(resolution, $2),
         platform_handled_at = CASE WHEN $4::varchar IS NULL THEN NULL ELSE $1::timestamptz END,
         platform_handled_by = $4,
         platform_outcome = CASE WHEN $4::varchar IS NULL THEN NULL ELSE $2 END,
         updated_at = now()
     WHERE (${where}) AND platform_handled_at IS NULL
       AND (resolved_at IS NULL OR $4::varchar IS NOT NULL)`,
    [by.now, resolution, by.userId, by.staff, ...values],
  );
  return result.rowCount ?? 0;
}

export async function resolveReportRow(
  tx: Sql,
  reportId: number,
  resolution: Resolution,
  by: Resolver,
): Promise<number> {
  return closeReports(tx, 'id = $5', [reportId], resolution, by);
}

/** Content has left every view: the reports about it (and, for a post, about its comments) are closed. */
export async function closeReportsOnContent(
  tx: Sql,
  target: { postId: number } | { commentId: number },
  by: Resolver,
): Promise<void> {
  if ('postId' in target) {
    await closeReports(
      tx,
      'post_id = $5 OR comment_id IN (SELECT id FROM group_comments WHERE post_id = $5)',
      [target.postId],
      'content_removed',
      by,
    );
  } else {
    await closeReports(tx, 'comment_id = $5', [target.commentId], 'content_removed', by);
  }
}

export async function closeReportsOnMember(
  tx: Sql,
  groupId: number,
  memberUserId: number,
  by: Resolver,
): Promise<void> {
  await closeReports(
    tx,
    'group_id = $5 AND member_user_id = $6',
    [groupId, memberUserId],
    'member_removed',
    by,
  );
}

export async function closeReportsInGroup(tx: Sql, groupId: number, by: Resolver): Promise<void> {
  await closeReports(tx, 'group_id = $5', [groupId], 'group_closed', by);
}

// --- the platform's side ---------------------------------------------------------

export interface QueueRow {
  reportId: number;
  groupId: number;
  groupName: string;
  targetKind: 'post' | 'comment' | 'member';
  category: string;
  priority: number;
  createdAt: Date;
  ackDueAt: Date;
  dueAt: Date;
  acknowledgedAt: Date | null;
  isAckOverdue: boolean;
  isOverdue: boolean;
  /** Rolish still has to decide; false when only the acknowledgement is missing. */
  needsDecision: boolean;
  /** The post, comment or membership has already left the group. Rolish still has to decide. */
  isContentGone: boolean;
}

/**
 * What Rolish still has to do, the two- and three-hour kinds first, oldest first within a
 * priority: every open report; every two-hour kind until Rolish itself has decided it,
 * whoever took the content away; and every report nobody has acknowledged.
 */
export async function loadQueue(now: Date, limit: number): Promise<QueueRow[]> {
  const { rows } = await sqlPool().query<QueueRow>(
    `SELECT id AS "reportId", group_id AS "groupId",
            (SELECT g.name FROM groups g WHERE g.id = group_reports.group_id) AS "groupName", target_kind AS "targetKind", category, priority,
            created_at AS "createdAt", ack_due_at AS "ackDueAt", due_at AS "dueAt",
            acknowledged_at AS "acknowledgedAt",
            (acknowledged_at IS NULL AND ack_due_at < $1) AS "isAckOverdue",
            (due_at < $1 AND platform_handled_at IS NULL AND (resolved_at IS NULL OR priority = 1)) AS "isOverdue",
            (platform_handled_at IS NULL AND (resolved_at IS NULL OR priority = 1)) AS "needsDecision",
            (resolved_at IS NOT NULL AND resolution <> 'no_action') AS "isContentGone"
     FROM group_reports
     WHERE acknowledged_at IS NULL
        OR (platform_handled_at IS NULL AND (resolved_at IS NULL OR priority = 1))
     ORDER BY priority, created_at, id
     LIMIT $2`,
    [now, limit],
  );
  return rows;
}

export interface StaffReportRow extends QueueRow {
  /** The post or comment, for a takedown. Null for a reported member. */
  targetId: number | null;
  /** The name the reported person uses in groups. */
  subjectName: string;
  /** Open or closed reports about the same person, this one left out. */
  otherReports: number;
  reportedText: string | null;
  details: string | null;
  /** What Rolish decided, or null. */
  outcome: string | null;
}

/** One report for staff, whatever its state. Who made it is never selected. */
export async function loadReportForStaff(
  reportId: number,
  now: Date,
): Promise<StaffReportRow | null> {
  return first(
    await sqlPool().query<StaffReportRow>(
      `SELECT r.id AS "reportId", r.group_id AS "groupId", r.target_kind AS "targetKind",
              r.category, r.priority, r.created_at AS "createdAt", r.ack_due_at AS "ackDueAt",
              r.due_at AS "dueAt", r.acknowledged_at AS "acknowledgedAt",
              (r.acknowledged_at IS NULL AND r.ack_due_at < $2) AS "isAckOverdue",
              (r.due_at < $2 AND n.needed) AS "isOverdue", n.needed AS "needsDecision",
              (r.resolved_at IS NOT NULL AND r.resolution <> 'no_action') AS "isContentGone",
              g.name AS "groupName", COALESCE(r.post_id, r.comment_id) AS "targetId",
              COALESCE(pr.display_name, 'Candidate') AS "subjectName",
              r.reported_text AS "reportedText", r.details, r.platform_outcome AS outcome,
              (SELECT count(*)::int FROM group_reports o
               LEFT JOIN group_posts op ON op.id = o.post_id
               LEFT JOIN group_comments oc ON oc.id = o.comment_id
               WHERE o.id <> r.id AND s.user_id IN
                 (o.member_user_id, op.author_user_id, oc.author_user_id)) AS "otherReports"
       FROM group_reports r
       JOIN groups g ON g.id = r.group_id
       LEFT JOIN group_posts p ON p.id = r.post_id
       LEFT JOIN group_comments c ON c.id = r.comment_id
       CROSS JOIN LATERAL (
         SELECT COALESCE(p.author_user_id, c.author_user_id, r.member_user_id) AS user_id) s
       CROSS JOIN LATERAL (
         SELECT r.platform_handled_at IS NULL AND (r.resolved_at IS NULL OR r.priority = 1)
           AS needed) n
       LEFT JOIN group_profiles pr ON pr.user_id = s.user_id
       WHERE r.id = $1`,
      [reportId, now],
    ),
  );
}

/** Where to send "we have your report". Only for that message: it is never shown. */
export async function loadReporterEmail(reportId: number): Promise<string | null> {
  const row = first(
    await sqlPool().query<{ email: string }>(
      `SELECT u.email FROM group_reports r JOIN users u ON u.id = r.reporter_user_id AND u.deleted_at IS NULL
       WHERE r.id = $1`,
      [reportId],
    ),
  );
  return row?.email ?? null;
}

interface Claim {
  by: string;
  at: Date;
}

/** Mark the report as acknowledged. False when it already is: of many at once, one gets it. */
export async function claimAcknowledgement(reportId: number, claim: Claim): Promise<boolean> {
  const result = await sqlPool().query(
    `UPDATE group_reports SET acknowledged_at = $2, acknowledged_by = $3, updated_at = now()
     WHERE id = $1 AND acknowledged_at IS NULL`,
    [reportId, claim.at, claim.by],
  );
  return (result.rowCount ?? 0) > 0;
}

/** Take back this very mark: the message did not go out. */
export async function releaseAcknowledgement(reportId: number, claim: Claim): Promise<void> {
  await sqlPool().query(
    `UPDATE group_reports SET acknowledged_at = NULL, acknowledged_by = NULL, updated_at = now()
     WHERE id = $1 AND acknowledged_at = $2 AND acknowledged_by = $3`,
    [reportId, claim.at, claim.by],
  );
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
  targetKind: 'post' | 'comment' | 'group' | 'member';
  postId: number | null;
  commentId: number | null;
  memberUserId?: number | null;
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
         reference, actor_label, report_id, received_at, acted_at, created_at, member_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11) RETURNING id`,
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
        takedown.memberUserId ?? null,
      ],
    ),
  );
  return (row as { id: number }).id;
}

export interface TakedownRow {
  id: number;
  reasonCode: string;
  receivedAt: Date;
  actedAt: Date;
}

/**
 * The record of what was already done, if this decision was made before. For a report that
 * Rolish has decided it is the record about the same post, comment, member or group, or
 * about the whole group. Without a report it is the record of the same order.
 */
export async function findTakedown(
  tx: Sql,
  target: {
    groupId: number;
    kind: NewTakedown['targetKind'];
    /** A post, comment or user id. Null for a group. */
    id: number | null;
  },
  decision: { reportId: number | null; reasonCode: string; reference: string | null },
): Promise<TakedownRow | null> {
  return first(
    await tx.query<TakedownRow>(
      `SELECT t.id, t.reason_code AS "reasonCode", t.received_at AS "receivedAt",
              t.acted_at AS "actedAt"
       FROM group_takedowns t
       WHERE t.group_id = $1
         AND CASE WHEN $4::int IS NULL
           THEN t.target_kind = $2 AND t.report_id IS NULL AND t.reason_code = $5
             AND t.reference IS NOT DISTINCT FROM $6::varchar
           ELSE t.target_kind IN ($2, 'group') AND EXISTS (SELECT 1 FROM group_reports r
             WHERE r.id = $4 AND r.platform_handled_at IS NOT NULL)
         END
         AND (t.target_kind = 'group'
           OR COALESCE(t.post_id, t.comment_id, t.member_user_id) = $3::int)
       ORDER BY t.id LIMIT 1`,
      [
        target.groupId,
        target.kind,
        target.id,
        decision.reportId,
        decision.reasonCode,
        decision.reference,
      ],
    ),
  );
}

export interface ReportToDecide {
  groupId: number;
  memberUserId: number | null;
  createdAt: Date;
  /** Rolish has decided it already. Whether the group has closed it does not matter. */
  isHandled: boolean;
}

/** Locked, unless `isLocked` is false. */
export async function loadReportToDecide(
  tx: Sql,
  reportId: number,
  { isLocked = true }: { isLocked?: boolean } = {},
): Promise<ReportToDecide | null> {
  return first(
    await tx.query<ReportToDecide>(
      `SELECT group_id AS "groupId", member_user_id AS "memberUserId", created_at AS "createdAt",
              platform_handled_at IS NOT NULL AS "isHandled"
       FROM group_reports WHERE id = $1 ${isLocked ? 'FOR UPDATE' : ''}`,
      [reportId],
    ),
  );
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
 * Everything still showing in a group that was taken down or has closed is marked as
 * removed from the moment the group went, so the keeping time runs on it too. One group,
 * or (null) every such group: the daily run also catches a group that closed before Rolish
 * did this, and a comment written in the same moment.
 */
export async function removeContentOfClosedGroups(
  tx: Sql,
  groupId: number | null,
  keptDays: number,
): Promise<void> {
  for (const table of ['group_posts', 'group_comments']) {
    await tx.query(
      `UPDATE ${table} t
       SET removed_at = COALESCE(g.taken_down_at, g.deleted_at), removed_by = 'platform',
           removal_reason = CASE WHEN g.taken_down_at IS NULL THEN 'group_closed' ELSE 'group_taken_down' END,
           purge_after = COALESCE(g.taken_down_at, g.deleted_at) + make_interval(days => $2),
           updated_at = now()
       FROM groups g
       WHERE g.id = t.group_id AND t.removed_at IS NULL
         AND (g.taken_down_at IS NOT NULL OR g.deleted_at IS NOT NULL)
         AND ($1::int IS NULL OR g.id = $1)`,
      [groupId, keptDays],
    );
  }
}

/**
 * Blank removed text whose keeping time is over, and the words on reports (the
 * reporter's, and those reported) decided that long ago. A two-hour kind keeps its words
 * until Rolish has decided it. The rows stay: that something was removed, when, by whom
 * and why remains on record.
 */
export async function purge(
  now: Date,
  reportsDecidedBefore: Date,
  batch: number,
): Promise<{ posts: number; comments: number; reports: number }> {
  const pool = sqlPool();
  await forgetReportWordsOfClosed();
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
    `UPDATE group_reports SET details = NULL, reported_text = NULL, updated_at = now()
     WHERE (details IS NOT NULL OR reported_text IS NOT NULL)
       AND CASE WHEN priority = 1 THEN platform_handled_at ELSE resolved_at END <= $1`,
    [reportsDecidedBefore],
  );
  return {
    posts: posts.rowCount ?? 0,
    comments: comments.rowCount ?? 0,
    reports: reports.rowCount ?? 0,
  };
}

/** The reports a person who deleted their account had made: there is nobody left to write to. */
export async function closeReceiptsOf(userId: number, now: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE group_reports SET acknowledged_at = $2, acknowledged_by = 'Account deleted', updated_at = now()
     WHERE reporter_user_id = $1 AND acknowledged_at IS NULL`,
    [userId, now],
  );
}

/** The words of a deleted account's reports, once each is decided. An open one still needs them. */
export async function forgetReportWordsOfClosed(): Promise<void> {
  await sqlPool().query(
    `UPDATE group_reports r SET details = NULL, updated_at = now() FROM users u
     WHERE u.id = r.reporter_user_id AND u.deleted_at IS NOT NULL AND r.details IS NOT NULL
       AND CASE WHEN r.priority = 1 THEN r.platform_handled_at ELSE r.resolved_at END IS NOT NULL`,
  );
}
