import { z } from 'zod';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { assertCandidate, assertRole, requireMembership } from './access';
import {
  priorityForHours,
  REMOVED_CONTENT_KEPT_DAYS,
  REPORT_ACK_HOURS,
  REPORT_CATEGORIES,
  REPORT_CATEGORY,
  REPORT_DETAILS_MAX,
  REPORTS_PER_DAY,
  TAKEDOWN_HOURS,
  TAKEDOWN_REASONS,
  type ReportCategory,
} from './constants';
import * as pq from './post-queries';
import { handOver } from './hand-over';
import { endMembership, loadMembership } from './queries';
import * as sq from './safety-queries';
import { cleanLine, cleanText } from './text';

/**
 * Safety: reports by members, removal by a group's moderators, and the platform's own
 * queue and takedowns (the duties of an intermediary under India's IT Rules).
 *
 * The first half is for candidates and checks membership like everything else. The
 * second half ("the platform") is for Rolish's staff: the functions take a staff label
 * rather than a user, and only the staff desk (`src/app/(staff)`) may call them.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
type Clock = { now?: Date };
const NOT_FOUND = 'That was not found in your groups.';
const ID = z.number().int().positive().max(2_147_483_647);

const keepUntil = (now: Date) => new Date(now.getTime() + REMOVED_CONTENT_KEPT_DAYS * DAY_MS);

/** Removal by a moderator or the platform: out of every view now, kept out of sight for 180 days. */
function heldRemoval(
  by: 'moderator' | 'platform',
  byUserId: number | null,
  reason: string,
  now: Date,
): pq.Removal {
  return { by, byUserId, reason, now, keepUntil: keepUntil(now), blankUnreported: false };
}

// --- reporting -------------------------------------------------------------------

const reportSchema = z.strictObject({
  kind: z.enum(['post', 'comment', 'member']),
  id: ID,
  category: z.enum(REPORT_CATEGORIES),
  details: z
    .string()
    .max(REPORT_DETAILS_MAX * 2)
    .optional(),
});

async function memberOrNotFound(tx: Sql, userId: number, groupId: number) {
  const membership = await loadMembership(tx, userId, groupId);
  if (!membership?.isActive) throw errors.notFound(NOT_FOUND);
  return membership;
}

/** Report a post, a comment or a member of a group the caller is in. */
export async function reportContent(
  userId: number,
  input: unknown,
  options: Clock = {},
): Promise<{ reportId: number }> {
  await assertCandidate(userId);
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('Choose what you are reporting and why.');
  const { kind, id, category } = parsed.data;
  let details: string | null = null;
  if (parsed.data.details?.trim()) {
    details = cleanText(parsed.data.details, REPORT_DETAILS_MAX);
    if (details === null) {
      throw errors.validation(`The details can be up to ${REPORT_DETAILS_MAX} characters.`);
    }
  }
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    let groupId: number;
    let memberUserId: number | null = null;
    let reportedText: string | null = null;
    if (kind === 'member') {
      const member = await sq.loadMemberAnywhere(tx, id);
      if (!member) throw errors.notFound(NOT_FOUND);
      await memberOrNotFound(tx, userId, member.groupId);
      if (member.userId === userId) throw errors.validation('You cannot report yourself.');
      groupId = member.groupId;
      memberUserId = member.userId;
    } else {
      // Locked, so its author cannot change or delete it while the words are copied.
      const content =
        kind === 'post'
          ? await pq.loadPostRef(tx, id, true)
          : await pq.loadCommentRef(tx, id, true);
      if (!content) throw errors.notFound(NOT_FOUND);
      await memberOrNotFound(tx, userId, content.groupId);
      groupId = content.groupId;
      reportedText = content.body;
    }
    await lockKey(tx, `group-reports:${userId}`);
    if (
      (await sq.countReportsSince(tx, userId, new Date(now.getTime() - DAY_MS))) >= REPORTS_PER_DAY
    ) {
      throw errors.rateLimited(`You can make ${REPORTS_PER_DAY} reports a day.`);
    }
    const hours = REPORT_CATEGORY[category].hours;
    const reportId = await sq.insertReport(
      tx,
      {
        groupId,
        reporterUserId: userId,
        targetKind: kind,
        postId: kind === 'post' ? id : null,
        commentId: kind === 'comment' ? id : null,
        memberUserId,
        category,
        details,
        reportedText,
        priority: priorityForHours(hours),
        ackDueAt: new Date(now.getTime() + REPORT_ACK_HOURS * HOUR_MS),
        dueAt: new Date(now.getTime() + hours * HOUR_MS),
      },
      now,
    );
    // Counts and codes only: never the words, never who.
    getLogger().info('groups.report_made', { reportId, category, kind });
    return { reportId };
  });
}

// --- a group's own moderation ------------------------------------------------------

export interface GroupReportView extends sq.GroupReportRow {
  categoryLabel: string;
  /** False for the two-hour kinds: a moderator can remove the content but cannot wave the report away. */
  canDismiss: boolean;
}

/** A group's open reports, for its owner and moderators. Who reported is never shown. */
export async function listGroupReports(
  userId: number,
  groupId: number,
): Promise<GroupReportView[]> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) =>
    assertRole(await requireMembership(tx, userId, groupId), 'moderator'),
  );
  return (await sq.loadGroupReports(groupId, userId)).map((report) => ({
    ...report,
    categoryLabel: REPORT_CATEGORY[report.category as ReportCategory]?.label ?? 'Something else',
    canDismiss: report.priority !== 1,
  }));
}

/** Decide an open report: remove what was reported, or dismiss it. */
export async function resolveReport(
  userId: number,
  reportId: number,
  action: 'remove' | 'dismiss',
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  if (action !== 'remove' && action !== 'dismiss') {
    throw errors.validation('Choose remove or dismiss.');
  }
  const now = options.now ?? new Date();
  await inSqlTransaction(async (tx) => {
    const report = await sq.loadOpenReport(tx, reportId);
    if (!report) throw errors.notFound('That report was not found.');
    const caller = await memberOrNotFound(tx, userId, report.groupId);
    assertRole(caller, 'moderator');
    if (report.subjectUserId === userId) {
      throw errors.forbidden(
        'A report about you must be decided by another moderator or the owner.',
      );
    }
    const by: sq.Resolver = { userId, staff: null, now };
    if (action === 'dismiss') {
      if (report.priority === 1) {
        throw errors.forbidden(
          'A report of this kind cannot be dismissed here. Remove the content, or leave it for Rolish to decide.',
        );
      }
      await sq.resolveReportRow(tx, reportId, 'no_action', by);
      return;
    }
    if (report.postId !== null) {
      await pq.removePost(
        tx,
        report.postId,
        heldRemoval('moderator', userId, report.category, now),
      );
      await sq.closeReportsOnContent(tx, { postId: report.postId }, by);
    } else if (report.commentId !== null) {
      await pq.removeComment(
        tx,
        report.commentId,
        heldRemoval('moderator', userId, report.category, now),
      );
      await sq.closeReportsOnContent(tx, { commentId: report.commentId }, by);
    } else if (report.memberUserId !== null) {
      const target = await loadMembership(tx, report.memberUserId, report.groupId, true);
      if (target?.isActive) {
        if (target.role === 'owner' || (target.role === 'moderator' && caller.role !== 'owner')) {
          throw errors.forbidden('Only the group’s owner can remove a moderator.');
        }
        await endMembership(tx, target.memberId, { removed: now, byUserId: userId });
      }
      await sq.closeReportsOnMember(tx, report.groupId, report.memberUserId, by);
    }
    // Whatever else happened, this report is decided.
    await sq.resolveReportRow(
      tx,
      reportId,
      report.memberUserId !== null ? 'member_removed' : 'content_removed',
      by,
    );
  });
}

async function moderate(
  userId: number,
  kind: 'post' | 'comment',
  id: number,
  now: Date,
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const content =
      kind === 'post' ? await pq.loadPostRef(tx, id, true) : await pq.loadCommentRef(tx, id, true);
    if (!content) throw errors.notFound(NOT_FOUND);
    assertRole(await memberOrNotFound(tx, userId, content.groupId), 'moderator');
    const removal = heldRemoval('moderator', userId, 'moderator', now);
    const by: sq.Resolver = { userId, staff: null, now };
    if (kind === 'post') {
      await pq.removePost(tx, id, removal);
      await sq.closeReportsOnContent(tx, { postId: id }, by);
    } else {
      await pq.removeComment(tx, id, removal);
      await sq.closeReportsOnContent(tx, { commentId: id }, by);
    }
  });
}

/** The owner or a moderator removes a post (and the comments under it) from the group. */
export async function removePost(
  userId: number,
  postId: number,
  options: Clock = {},
): Promise<void> {
  await moderate(userId, 'post', postId, options.now ?? new Date());
}

export async function removeComment(
  userId: number,
  commentId: number,
  options: Clock = {},
): Promise<void> {
  await moderate(userId, 'comment', commentId, options.now ?? new Date());
}

// --- the platform ------------------------------------------------------------------

/** What Rolish still has to do about reports, most urgent first, with what is past its time. */
export async function listReportQueue(
  options: Clock & { limit?: number } = {},
): Promise<sq.QueueRow[]> {
  return sq.loadQueue(options.now ?? new Date(), Math.min(options.limit ?? 100, 500));
}

export function staffLabel(value: unknown): string {
  const label = cleanLine(value, 80);
  if (!label) throw errors.validation('Say who is acting for Rolish.');
  return label;
}

/** Record that Rolish told the reporter their complaint was received (due within 24 hours). */
export async function acknowledgeReport(
  reportId: number,
  staff: string,
  options: Clock = {},
): Promise<void> {
  const label = staffLabel(staff);
  if ((await sq.acknowledge(reportId, label, options.now ?? new Date())) === 0) {
    throw errors.notFound('That report was not found.');
  }
}

const takedownSchema = z.strictObject({
  targetKind: z.enum(['post', 'comment', 'group']),
  targetId: ID,
  reasonCode: z.enum(TAKEDOWN_REASONS),
  reference: z.string().max(200).optional(),
  actorLabel: z.string(),
  reportId: ID.optional(),
  /** When the order or complaint reached Rolish. Now, when not given. */
  receivedAt: z.date().optional(),
});
export type TakedownInput = z.input<typeof takedownSchema>;

/**
 * Take down a post, a comment or a whole group for the platform. It is hidden in the
 * same transaction that records who acted, when the order or complaint arrived, when
 * it was acted on and why. The text is kept, out of view, for 180 days.
 *
 * The same decision made again, by a second press or a second person, changes nothing and
 * answers with the first record.
 */
export async function platformTakedown(
  input: TakedownInput,
  options: Clock = {},
): Promise<{ takedownId: number; hoursAllowed: number; actedWithinLimit: boolean }> {
  const parsed = takedownSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('That takedown is not complete.');
  const { targetKind, targetId, reasonCode } = parsed.data;
  const actorLabel = staffLabel(parsed.data.actorLabel);
  const reference = parsed.data.reference ? cleanLine(parsed.data.reference, 200) : null;
  const now = options.now ?? new Date();
  const receivedAt = parsed.data.receivedAt ?? now;
  const by: sq.Resolver = { userId: null, staff: actorLabel, now };
  const done = await inSqlTransaction(async (tx) => {
    // Both of these lock what is taken down, so the same decision waits here for the first.
    const content =
      targetKind === 'group' ? null : await sq.loadContentForTakedown(tx, targetKind, targetId);
    if (targetKind === 'group') {
      if (!(await sq.groupExists(tx, targetId))) throw errors.notFound('That group was not found.');
    } else if (!content) throw errors.notFound('That content was not found.');
    const groupId = content?.groupId ?? targetId;
    const reportId =
      parsed.data.reportId !== undefined &&
      (await sq.reportBelongsTo(tx, parsed.data.reportId, groupId))
        ? parsed.data.reportId
        : null;
    const earlier = await sq.findTakedown(
      tx,
      { groupId, kind: targetKind, id: targetKind === 'group' ? null : targetId },
      { reportId, reasonCode, reference },
    );
    if (earlier) return { ...earlier, isNew: false };
    if (targetKind === 'group') {
      await sq.markGroupTakenDown(tx, groupId, now);
      await sq.removeContentOfClosedGroups(tx, groupId, REMOVED_CONTENT_KEPT_DAYS);
      await sq.closeReportsInGroup(tx, groupId, by);
    } else {
      const removal = heldRemoval('platform', null, reasonCode, now);
      if (targetKind === 'post') {
        await pq.removePost(tx, targetId, removal);
        await sq.closeReportsOnContent(tx, { postId: targetId }, by);
      } else {
        await pq.removeComment(tx, targetId, removal);
        await sq.closeReportsOnContent(tx, { commentId: targetId }, by);
      }
    }
    if (reportId !== null) await sq.resolveReportRow(tx, reportId, 'content_removed', by);
    const id = await sq.insertTakedown(
      tx,
      {
        groupId,
        targetKind,
        postId: targetKind === 'post' ? targetId : null,
        commentId: targetKind === 'comment' ? targetId : null,
        reasonCode,
        reference,
        actorLabel,
        reportId,
        receivedAt,
      },
      now,
    );
    return { id, reasonCode, receivedAt, actedAt: now, isNew: true };
  });
  const hoursAllowed = TAKEDOWN_HOURS[done.reasonCode as keyof typeof TAKEDOWN_HOURS];
  if (done.isNew) {
    getLogger().info('groups.takedown', { takedownId: done.id, targetKind, reasonCode });
  }
  return {
    takedownId: done.id,
    hoursAllowed,
    actedWithinLimit: done.actedAt.getTime() - done.receivedAt.getTime() <= hoursAllowed * HOUR_MS,
  };
}

/** Rolish looked at a report and there is nothing to act on. The only way to close a false two-hour report. */
export async function platformDismissReport(
  reportId: number,
  staff: string,
  options: Clock = {},
): Promise<void> {
  const label = staffLabel(staff);
  const now = options.now ?? new Date();
  await inSqlTransaction(async (tx) => {
    const report = await sq.loadReportToDecide(tx, reportId);
    if (!report || report.isHandled) {
      throw errors.notFound('That report was not found.');
    }
    await sq.resolveReportRow(tx, reportId, 'no_action', { userId: null, staff: label, now });
  });
  getLogger().info('groups.report_dismissed_by_platform', { reportId });
}

const memberRemovalSchema = z.strictObject({
  reportId: ID,
  reasonCode: z.enum(TAKEDOWN_REASONS),
  reference: z.string().max(200).optional(),
  actorLabel: z.string(),
});

/**
 * Remove a reported member from the group for the platform, recorded like a takedown.
 * They cannot come back. A group that loses its owner this way gets another, or closes.
 * Made again, also from another report about them, it answers with the first record.
 */
export async function platformRemoveMember(
  input: z.input<typeof memberRemovalSchema>,
  options: Clock = {},
): Promise<{ takedownId: number }> {
  const parsed = memberRemovalSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('That removal is not complete.');
  const { reportId, reasonCode } = parsed.data;
  const actorLabel = staffLabel(parsed.data.actorLabel);
  const reference = parsed.data.reference ? cleanLine(parsed.data.reference, 200) : null;
  const now = options.now ?? new Date();
  const takedownId = await inSqlTransaction(async (tx) => {
    // The group's lock first: two reports about one member are then decided one by one.
    const found = await sq.loadReportToDecide(tx, reportId, { isLocked: false });
    if (found) await lockKey(tx, `group:${found.groupId}`);
    const report = await sq.loadReportToDecide(tx, reportId);
    if (!report || report.memberUserId === null) {
      throw errors.notFound('That report about a member was not found.');
    }
    const { groupId, memberUserId } = report;
    if (report.isHandled) {
      const earlier = await sq.findTakedown(
        tx,
        { groupId, kind: 'member', id: memberUserId },
        { reportId, reasonCode, reference },
      );
      if (earlier) return earlier.id;
      throw errors.notFound('That report about a member was not found.');
    }
    const target = await loadMembership(tx, memberUserId, groupId, true);
    if (target && !target.wasRemoved) {
      await endMembership(tx, target.memberId, { removed: now, byUserId: null });
      if (target.isActive && target.role === 'owner') await handOver(tx, groupId, now);
    }
    await sq.closeReportsOnMember(tx, groupId, memberUserId, {
      userId: null,
      staff: actorLabel,
      now,
    });
    return sq.insertTakedown(
      tx,
      {
        groupId,
        targetKind: 'member',
        postId: null,
        commentId: null,
        memberUserId,
        reasonCode,
        reference,
        actorLabel,
        reportId,
        receivedAt: report.createdAt,
      },
      now,
    );
  });
  getLogger().info('groups.takedown', { takedownId, targetKind: 'member', reasonCode });
  return { takedownId };
}

/** Run by the worker each day: blank removed text whose 180 days are over. Safe to run again. */
export async function purgeRemovedContent(
  options: Clock = {},
): Promise<{ posts: number; comments: number; reports: number }> {
  const now = options.now ?? new Date();
  await inSqlTransaction((tx) =>
    sq.removeContentOfClosedGroups(tx, null, REMOVED_CONTENT_KEPT_DAYS),
  );
  const result = await sq.purge(
    now,
    new Date(now.getTime() - REMOVED_CONTENT_KEPT_DAYS * DAY_MS),
    5000,
  );
  if (result.posts + result.comments + result.reports > 0) {
    getLogger().info('groups.purged', result);
  }
  return result;
}
