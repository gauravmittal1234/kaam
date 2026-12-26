import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { ACTIVE_MEMBER, LIVE_GROUP } from './queries';

/**
 * Database access for posts and comments. A post or comment that has been removed (by
 * its author, a moderator or the platform) is never returned by the read queries here.
 */

const VISIBLE_POST = 'p.removed_at IS NULL';
const VISIBLE_COMMENT = 'c.removed_at IS NULL';

export async function countPostsSince(tx: Sql, userId: number, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM group_posts WHERE author_user_id = $1 AND created_at > $2',
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

export async function countCommentsSince(tx: Sql, userId: number, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM group_comments WHERE author_user_id = $1 AND created_at > $2',
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

export async function insertPost(
  tx: Sql,
  post: { groupId: number; userId: number; body: string; sharedRoleId: number | null },
  now: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_posts (group_id, author_user_id, body, shared_role_id, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [post.groupId, post.userId, post.body, post.sharedRoleId, now],
    ),
  );
  return (row as { id: number }).id;
}

export async function insertComment(
  tx: Sql,
  comment: { postId: number; groupId: number; userId: number; body: string },
  now: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_comments (post_id, group_id, author_user_id, body, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [comment.postId, comment.groupId, comment.userId, comment.body, now],
    ),
  );
  return (row as { id: number }).id;
}

/** New activity: the group moves up, and the author has by definition read it. */
export async function touchActivity(
  tx: Sql,
  groupId: number,
  authorUserId: number,
  now: Date,
): Promise<void> {
  await tx.query('UPDATE groups SET last_activity_at = $2, updated_at = now() WHERE id = $1', [
    groupId,
    now,
  ]);
  await tx.query(
    `UPDATE group_members SET last_read_at = $3, updated_at = now()
     WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL AND removed_at IS NULL`,
    [groupId, authorUserId, now],
  );
}

export interface ContentRef {
  id: number;
  groupId: number;
  authorUserId: number;
  /** For a comment, the post it is under. */
  postId: number | null;
  body: string;
}

/** A visible post in a live group, by id. The caller checks membership of `groupId`. */
export async function loadPostRef(
  tx: Sql,
  postId: number,
  lock = false,
): Promise<ContentRef | null> {
  return first(
    await tx.query<ContentRef>(
      `SELECT p.id, p.group_id AS "groupId", p.author_user_id AS "authorUserId", NULL::int AS "postId", p.body
       FROM group_posts p JOIN groups g ON g.id = p.group_id AND ${LIVE_GROUP}
       WHERE p.id = $1 AND ${VISIBLE_POST} ${lock ? 'FOR UPDATE OF p' : ''}`,
      [postId],
    ),
  );
}

/** A visible comment under a visible post in a live group, by id. */
export async function loadCommentRef(
  tx: Sql,
  commentId: number,
  lock = false,
): Promise<ContentRef | null> {
  return first(
    await tx.query<ContentRef>(
      `SELECT c.id, c.group_id AS "groupId", c.author_user_id AS "authorUserId", c.post_id AS "postId", c.body
       FROM group_comments c
       JOIN group_posts p ON p.id = c.post_id AND ${VISIBLE_POST}
       JOIN groups g ON g.id = c.group_id AND ${LIVE_GROUP}
       WHERE c.id = $1 AND ${VISIBLE_COMMENT} ${lock ? 'FOR UPDATE OF c' : ''}`,
      [commentId],
    ),
  );
}

export async function updatePostBody(
  tx: Sql,
  postId: number,
  body: string,
  now: Date,
): Promise<void> {
  await tx.query(
    'UPDATE group_posts SET body = $2, edited_at = $3, updated_at = now() WHERE id = $1',
    [postId, body, now],
  );
}

export type RemovedBy = 'author' | 'moderator' | 'platform';
export interface Removal {
  by: RemovedBy;
  byUserId: number | null;
  reason: string | null;
  now: Date;
  /** Until when the text is kept, out of view. */
  keepUntil: Date;
  /**
   * True: text that nobody has reported is blanked now and only reported text is kept
   * (an author deleting their own words). False: everything is kept until `keepUntil`.
   */
  blankUnreported: boolean;
}

const REMOVE_SET = (table: 'group_posts' | 'group_comments', reported: string) => `
  UPDATE ${table} t
  SET removed_at = $2, removed_by = $3, removed_by_user_id = $4, removal_reason = $5,
      body = CASE WHEN $7 AND NOT ${reported} THEN '' ELSE t.body END,
      purged_at = CASE WHEN $7 AND NOT ${reported} THEN $2::timestamptz ELSE NULL END,
      purge_after = CASE WHEN $7 AND NOT ${reported} THEN NULL ELSE $6::timestamptz END,
      updated_at = now()`;

/** Take a post out of every view, with the comments under it. */
export async function removePost(tx: Sql, postId: number, removal: Removal): Promise<void> {
  const params = [
    postId,
    removal.now,
    removal.by,
    removal.byUserId,
    removal.reason,
    removal.keepUntil,
    removal.blankUnreported,
  ];
  await tx.query(
    `${REMOVE_SET('group_posts', 'EXISTS (SELECT 1 FROM group_reports r WHERE r.post_id = t.id)')}
     WHERE t.id = $1 AND t.removed_at IS NULL`,
    params,
  );
  await tx.query(
    `${REMOVE_SET('group_comments', 'EXISTS (SELECT 1 FROM group_reports r WHERE r.comment_id = t.id)')}
     WHERE t.post_id = $1 AND t.removed_at IS NULL`,
    params,
  );
}

export async function removeComment(tx: Sql, commentId: number, removal: Removal): Promise<void> {
  await tx.query(
    `${REMOVE_SET('group_comments', 'EXISTS (SELECT 1 FROM group_reports r WHERE r.comment_id = t.id)')}
     WHERE t.id = $1 AND t.removed_at IS NULL`,
    [
      commentId,
      removal.now,
      removal.by,
      removal.byUserId,
      removal.reason,
      removal.keepUntil,
      removal.blankUnreported,
    ],
  );
}

export interface PostRow {
  postId: number;
  groupId: number;
  groupName: string;
  authorName: string;
  /** The author's membership of this group, ended or not: what blocking them needs. */
  authorMemberId: number | null;
  isYours: boolean;
  isHidden: boolean;
  body: string | null;
  sharedRoleId: number | null;
  createdAt: Date;
  editedAt: Date | null;
  commentCount: number;
}

/** $1 is always the viewer. A blocked author's words are not sent to the person who blocked them. */
const BLOCKED = (alias: string) => `EXISTS (SELECT 1 FROM group_blocks b
  WHERE b.blocker_user_id = $1 AND b.blocked_user_id = ${alias}.author_user_id AND b.deleted_at IS NULL)`;

const POST_COLUMNS = `
  p.id AS "postId", p.group_id AS "groupId", g.name AS "groupName",
  COALESCE(pr.display_name, 'Candidate') AS "authorName",
  (SELECT m.id FROM group_members m
   WHERE m.group_id = p.group_id AND m.user_id = p.author_user_id) AS "authorMemberId",
  (p.author_user_id = $1) AS "isYours",
  ${BLOCKED('p')} AS "isHidden",
  CASE WHEN ${BLOCKED('p')} THEN NULL ELSE p.body END AS body,
  CASE WHEN ${BLOCKED('p')} THEN NULL ELSE p.shared_role_id END AS "sharedRoleId",
  p.created_at AS "createdAt", p.edited_at AS "editedAt",
  (SELECT count(*)::int FROM group_comments c WHERE c.post_id = p.id AND ${VISIBLE_COMMENT}) AS "commentCount"`;

const POST_FROM = `
  FROM group_posts p
  JOIN groups g ON g.id = p.group_id AND ${LIVE_GROUP}
  LEFT JOIN group_profiles pr ON pr.user_id = p.author_user_id`;

/** One group's visible posts, newest first, older than `beforeId` when given. */
export async function loadFeed(
  viewerUserId: number,
  groupId: number,
  beforeId: number | null,
  limit: number,
): Promise<PostRow[]> {
  const { rows } = await sqlPool().query<PostRow>(
    `SELECT ${POST_COLUMNS} ${POST_FROM}
     WHERE p.group_id = $2 AND ${VISIBLE_POST} AND ($3::int IS NULL OR p.id < $3)
     ORDER BY p.id DESC LIMIT $4`,
    [viewerUserId, groupId, beforeId, limit],
  );
  return rows;
}

/** Visible posts across every group the viewer is a member of, newest first. */
export async function loadRecentPosts(
  viewerUserId: number,
  beforeId: number | null,
  limit: number,
): Promise<PostRow[]> {
  const { rows } = await sqlPool().query<PostRow>(
    `SELECT ${POST_COLUMNS} ${POST_FROM}
     WHERE p.group_id IN (SELECT m.group_id FROM group_members m WHERE m.user_id = $1 AND ${ACTIVE_MEMBER})
       AND ${VISIBLE_POST} AND ($2::int IS NULL OR p.id < $2)
     ORDER BY p.id DESC LIMIT $3`,
    [viewerUserId, beforeId, limit],
  );
  return rows;
}

export async function loadPost(viewerUserId: number, postId: number): Promise<PostRow | null> {
  return first(
    await sqlPool().query<PostRow>(
      `SELECT ${POST_COLUMNS} ${POST_FROM} WHERE p.id = $2 AND ${VISIBLE_POST}`,
      [viewerUserId, postId],
    ),
  );
}

export interface CommentRow {
  commentId: number;
  groupId: number;
  authorName: string;
  /** The author's membership of this group, ended or not: what blocking them needs. */
  authorMemberId: number | null;
  isYours: boolean;
  isHidden: boolean;
  body: string | null;
  createdAt: Date;
}

/** One post's visible comments, newest first, older than `beforeId` when given. */
export async function loadComments(
  viewerUserId: number,
  postId: number,
  beforeId: number | null,
  limit: number,
): Promise<CommentRow[]> {
  const { rows } = await sqlPool().query<CommentRow>(
    `SELECT c.id AS "commentId", c.group_id AS "groupId", COALESCE(pr.display_name, 'Candidate') AS "authorName",
            (SELECT m.id FROM group_members m
             WHERE m.group_id = c.group_id AND m.user_id = c.author_user_id) AS "authorMemberId",
            (c.author_user_id = $1) AS "isYours",
            ${BLOCKED('c')} AS "isHidden",
            CASE WHEN ${BLOCKED('c')} THEN NULL ELSE c.body END AS body,
            c.created_at AS "createdAt"
     FROM group_comments c
     LEFT JOIN group_profiles pr ON pr.user_id = c.author_user_id
     WHERE c.post_id = $2 AND ${VISIBLE_COMMENT} AND ($3::int IS NULL OR c.id < $3)
     ORDER BY c.id DESC LIMIT $4`,
    [viewerUserId, postId, beforeId, limit],
  );
  return rows;
}
