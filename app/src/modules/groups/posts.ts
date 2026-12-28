import { z } from 'zod';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getCompanyLogos } from '@/modules/companies';
import { getMatchForRole } from '@/modules/matching';
import { getRole, ROLISH_PROVIDER, type RoleDetail } from '@/modules/roles';
import { assertCandidate, requireMembership } from './access';
import {
  COMMENT_MAX_CHARS,
  COMMENTS_PER_DAY,
  COMMENTS_SHOWN_MAX,
  FEED_PAGE_SIZE,
  POST_MAX_CHARS,
  POSTS_PER_DAY,
  REMOVED_CONTENT_KEPT_DAYS,
  type MemberRole,
  type SensitiveKind,
} from './constants';
import * as pq from './post-queries';
import { touchRead } from './queries';
import { closeReportsOnContent, hasOpenReport } from './safety-queries';
import { cleanText, findSensitivePatterns } from './text';

/**
 * Posts and comments: plain text and links, nothing else. There is no upload, no HTML
 * and no field for anything but the author's words and, on a post, one role to share.
 */

const DAY_MS = 86_400_000;
type Clock = { now?: Date };
const POST_NOT_FOUND = 'That post was not found.';
const COMMENT_NOT_FOUND = 'That comment was not found.';

// Strict: a field this does not name (an attachment, a connection, a message) is refused.
const postSchema = z.strictObject({
  body: z.string(),
  sharedRoleId: z.number().int().positive().max(2_147_483_647).optional(),
  confirmed: z.boolean().optional(),
});
const textSchema = z.strictObject({ body: z.string(), confirmed: z.boolean().optional() });

function bodyOf(raw: string, max: number, allowEmpty = false): string {
  if (allowEmpty && raw.trim() === '') return '';
  const body = cleanText(raw, max);
  if (body === null) {
    throw errors.validation(`Write something, up to ${max.toLocaleString('en-IN')} characters.`);
  }
  return body;
}

/**
 * Things that look like someone's phone number, email, Aadhaar or PAN. Found and not
 * yet confirmed: nothing is saved and the kinds come back, so the screen can ask
 * "post anyway?". It is a warning, never a block.
 */
function unconfirmedWarnings(body: string, confirmed: boolean | undefined): SensitiveKind[] {
  return confirmed ? [] : findSensitivePatterns(body);
}

export interface SharedRole {
  roleId: number;
  title: string;
  companyName: string;
  /** The address of the company's logo, where it has one that may be shown. */
  logo: string | null;
  place: string | null;
  /** What the posting itself says. Nothing about the person sharing it. */
  pay: RoleDetail['pay'];
  isOpen: boolean;
  /** The company's own posting, when the role is not one posted on Rolish. */
  postingUrl: string | null;
}

async function describeRoles(ids: (number | null)[]): Promise<Map<number, SharedRole>> {
  const distinct = [...new Set(ids.filter((id): id is number => id !== null))];
  const roles = await Promise.all(distinct.map((id) => getRole(id)));
  const logos = await getCompanyLogos(roles.map((role) => role?.companyId));
  const map = new Map<number, SharedRole>();
  for (const role of roles) {
    if (!role) continue;
    map.set(role.id, {
      roleId: role.id,
      title: role.title,
      companyName: role.companyName,
      logo: logos.get(role.companyId) ?? null,
      place: role.locations[0]?.indiaCity ?? role.locations[0]?.name ?? null,
      pay: role.pay,
      isOpen: role.isOpen,
      postingUrl:
        role.provider !== ROLISH_PROVIDER && /^https:\/\//.test(role.applyUrl)
          ? role.applyUrl
          : null,
    });
  }
  return map;
}

export interface PostView extends Omit<pq.PostRow, 'sharedRoleId'> {
  sharedRole: SharedRole | null;
}

async function toViews(rows: pq.PostRow[]): Promise<PostView[]> {
  const roles = await describeRoles(rows.map((row) => row.sharedRoleId));
  return rows.map(({ sharedRoleId, ...row }) => ({
    ...row,
    sharedRole: sharedRoleId === null ? null : (roles.get(sharedRoleId) ?? null),
  }));
}

// --- writing -------------------------------------------------------------------

export async function createPost(
  userId: number,
  groupId: number,
  input: unknown,
  options: Clock = {},
): Promise<{ postId: number | null; warnings: SensitiveKind[] }> {
  await assertCandidate(userId);
  const parsed = postSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation('A post is text, and optionally one role from your matches.');
  }
  const sharedRoleId = parsed.data.sharedRoleId ?? null;
  const body = bodyOf(parsed.data.body, POST_MAX_CHARS, sharedRoleId !== null);
  const now = options.now ?? new Date();
  await inSqlTransaction((tx) => requireMembership(tx, userId, groupId));
  // A role can be shared only by someone who has it among their own matches.
  if (sharedRoleId !== null && !(await getMatchForRole(userId, sharedRoleId))) {
    throw errors.validation('You can share a role from your own matches.');
  }
  const warnings = unconfirmedWarnings(body, parsed.data.confirmed);
  if (warnings.length > 0) return { postId: null, warnings };
  return inSqlTransaction(async (tx) => {
    await requireMembership(tx, userId, groupId, { lock: true });
    // One at a time per person, whichever group it is for, so the count below holds.
    await lockKey(tx, `group-posts:${userId}`);
    if ((await pq.countPostsSince(tx, userId, new Date(now.getTime() - DAY_MS))) >= POSTS_PER_DAY) {
      throw errors.rateLimited(`You can post ${POSTS_PER_DAY} times a day. Try again tomorrow.`);
    }
    const postId = await pq.insertPost(tx, { groupId, userId, body, sharedRoleId }, now);
    await pq.touchActivity(tx, groupId, userId, now);
    return { postId, warnings: [] };
  });
}

/** A visible post the caller can see as a member of its group. Anything else is "not found". */
async function postForMember(tx: Sql, userId: number, postId: number, lock = false) {
  const post = await pq.loadPostRef(tx, postId, lock);
  if (!post) throw errors.notFound(POST_NOT_FOUND);
  try {
    return { post, membership: await requireMembership(tx, userId, post.groupId) };
  } catch {
    throw errors.notFound(POST_NOT_FOUND);
  }
}

async function commentForMember(tx: Sql, userId: number, commentId: number, lock = false) {
  const comment = await pq.loadCommentRef(tx, commentId, lock);
  if (!comment) throw errors.notFound(COMMENT_NOT_FOUND);
  try {
    return { comment, membership: await requireMembership(tx, userId, comment.groupId) };
  } catch {
    throw errors.notFound(COMMENT_NOT_FOUND);
  }
}

export async function editPost(
  userId: number,
  postId: number,
  input: unknown,
  options: Clock = {},
): Promise<{ saved: boolean; warnings: SensitiveKind[] }> {
  await assertCandidate(userId);
  const parsed = textSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('A post is text.');
  return inSqlTransaction(async (tx) => {
    const { post } = await postForMember(tx, userId, postId, true);
    if (post.authorUserId !== userId) throw errors.forbidden('You can change only your own posts.');
    const body = bodyOf(parsed.data.body, POST_MAX_CHARS);
    const warnings = unconfirmedWarnings(body, parsed.data.confirmed);
    if (warnings.length > 0) return { saved: false, warnings };
    if (await hasOpenReport(tx, postId)) {
      throw errors.conflict(
        'This post has been reported, so it cannot be changed until the report is decided. You can still delete it.',
      );
    }
    await pq.updatePostBody(tx, postId, body, options.now ?? new Date());
    return { saved: true, warnings: [] };
  });
}

/** What an author's own delete does: gone from every view now; text nobody reported is blanked now. */
function authorRemoval(userId: number, now: Date): pq.Removal {
  return {
    by: 'author',
    byUserId: userId,
    reason: null,
    now,
    keepUntil: new Date(now.getTime() + REMOVED_CONTENT_KEPT_DAYS * DAY_MS),
    blankUnreported: true,
  };
}

export async function deletePost(
  userId: number,
  postId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const { post } = await postForMember(tx, userId, postId, true);
    if (post.authorUserId !== userId) throw errors.forbidden('You can delete only your own posts.');
    const now = options.now ?? new Date();
    await pq.removePost(tx, postId, authorRemoval(userId, now));
    // Gone from view, so the group has nothing left to decide. The reported text is still
    // kept, and a report of a two-hour kind stays with Rolish.
    await closeReportsOnContent(tx, { postId }, { userId, staff: null, now });
  });
}

export async function addComment(
  userId: number,
  postId: number,
  input: unknown,
  options: Clock = {},
): Promise<{ commentId: number | null; warnings: SensitiveKind[] }> {
  await assertCandidate(userId);
  const parsed = textSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('A comment is text.');
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    const { post } = await postForMember(tx, userId, postId, true);
    const body = bodyOf(parsed.data.body, COMMENT_MAX_CHARS);
    const warnings = unconfirmedWarnings(body, parsed.data.confirmed);
    if (warnings.length > 0) return { commentId: null, warnings };
    await lockKey(tx, `group-comments:${userId}`);
    const recent = await pq.countCommentsSince(tx, userId, new Date(now.getTime() - DAY_MS));
    if (recent >= COMMENTS_PER_DAY) {
      throw errors.rateLimited(
        `You can comment ${COMMENTS_PER_DAY} times a day. Try again tomorrow.`,
      );
    }
    const commentId = await pq.insertComment(
      tx,
      { postId, groupId: post.groupId, userId, body },
      now,
    );
    await pq.touchActivity(tx, post.groupId, userId, now);
    return { commentId, warnings: [] };
  });
}

export async function deleteComment(
  userId: number,
  commentId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const { comment } = await commentForMember(tx, userId, commentId, true);
    if (comment.authorUserId !== userId) {
      throw errors.forbidden('You can delete only your own comments.');
    }
    const now = options.now ?? new Date();
    await pq.removeComment(tx, commentId, authorRemoval(userId, now));
    await closeReportsOnContent(tx, { commentId }, { userId, staff: null, now });
  });
}

// --- reading -------------------------------------------------------------------

function cursorOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647
    ? value
    : null;
}

export interface PostPage {
  posts: PostView[];
  /** Pass as `beforeId` for the next, older page. Null when there are no more. */
  nextBeforeId: number | null;
}

async function page(rows: pq.PostRow[]): Promise<PostPage> {
  const shown = rows.slice(0, FEED_PAGE_SIZE);
  return {
    posts: await toViews(shown),
    nextBeforeId: rows.length > FEED_PAGE_SIZE ? (shown[shown.length - 1]?.postId ?? null) : null,
  };
}

export async function listFeed(
  userId: number,
  groupId: number,
  filter: { beforeId?: unknown },
): Promise<PostPage> {
  await assertCandidate(userId);
  await inSqlTransaction((tx) => requireMembership(tx, userId, groupId));
  return page(await pq.loadFeed(userId, groupId, cursorOf(filter?.beforeId), FEED_PAGE_SIZE + 1));
}

/** Recent posts across the caller's own groups, for the groups home. */
export async function listRecentPosts(
  userId: number,
  filter: { beforeId?: unknown },
): Promise<PostPage> {
  await assertCandidate(userId);
  return page(await pq.loadRecentPosts(userId, cursorOf(filter?.beforeId), FEED_PAGE_SIZE + 1));
}

export interface PostDetail {
  post: PostView;
  /** Oldest first. The newest ones, unless earlier ones were asked for. */
  comments: pq.CommentRow[];
  /** Pass as `beforeCommentId` for the comments before these. Null when there are none. */
  earlierBeforeId: number | null;
  group: { groupId: number; name: string; role: MemberRole };
}

export async function getPost(
  userId: number,
  postId: number,
  filter: { beforeCommentId?: unknown } = {},
): Promise<PostDetail> {
  await assertCandidate(userId);
  const { membership } = await inSqlTransaction((tx) => postForMember(tx, userId, postId));
  const row = await pq.loadPost(userId, postId);
  if (!row) throw errors.notFound(POST_NOT_FOUND);
  const [post] = await toViews([row]);
  const found = await pq.loadComments(
    userId,
    postId,
    cursorOf(filter.beforeCommentId),
    COMMENTS_SHOWN_MAX + 1,
  );
  const shown = found.slice(0, COMMENTS_SHOWN_MAX);
  return {
    post: post as PostView,
    comments: shown.toReversed(),
    earlierBeforeId:
      found.length > COMMENTS_SHOWN_MAX ? (shown[shown.length - 1]?.commentId ?? null) : null,
    group: { groupId: row.groupId, name: row.groupName, role: membership.role },
  };
}

/** The caller has looked at the group: nothing in it is new to them until the next post or comment. */
export async function markGroupRead(
  userId: number,
  groupId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction((tx) => requireMembership(tx, userId, groupId));
  await touchRead(userId, groupId, options.now ?? new Date());
}

export type CommentView = pq.CommentRow;
