import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { REPORTS_PER_DAY } from './constants';
import {
  acknowledgeReport,
  addComment,
  createPost,
  deletePost,
  getGroup,
  getPost,
  listFeed,
  listGroupReports,
  listMyGroups,
  listReportQueue,
  platformTakedown,
  purgeRemovedContent,
  removeComment,
  removePost,
  reportContent,
  resolveReport,
  setMemberRole,
} from './index';
import { daysAfter, hoursAfter, makeWorld, memberIdOf, rejection, T0, type World } from './testing';

let w: World;
let postId: number;
let commentId: number;
const row = async (table: string, id: number) =>
  (await getPool().query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0] as Record<
    string,
    unknown
  >;
const report = (userId: number, input: object, at = hoursAfter(2)) =>
  reportContent(userId, input, { now: at });

beforeEach(async () => {
  await resetDatabase();
  w = await makeWorld();
  // Ben is the moderator; Chitra an ordinary member.
  await setMemberRole(w.asha, w.groupId, await memberIdOf(w.groupId, w.ben), 'moderator');
  postId = (
    await createPost(w.chitra, w.groupId, { body: 'a post by chitra' }, { now: hoursAfter(1) })
  ).postId as number;
  commentId = (
    await addComment(w.asha, postId, { body: 'a comment by asha' }, { now: hoursAfter(1) })
  ).commentId as number;
});
afterEach(() => undefined);
afterAll(() => closeDb());

describe('reporting', () => {
  it('a member reports a post, a comment or a member, with the clocks the category sets', async () => {
    const one = await report(w.ben, {
      kind: 'post',
      id: postId,
      category: 'personal_data',
      details: ' has a phone number ',
    });
    const two = await report(w.chitra, {
      kind: 'comment',
      id: commentId,
      category: 'impersonation',
    });
    const three = await report(w.asha, {
      kind: 'member',
      id: await memberIdOf(w.groupId, w.chitra),
      category: 'spam',
    });
    expect(await row('group_reports', one.reportId)).toMatchObject({
      group_id: w.groupId,
      reporter_user_id: w.ben,
      target_kind: 'post',
      post_id: postId,
      category: 'personal_data',
      details: 'has a phone number',
      priority: 2,
      ack_due_at: hoursAfter(2 + 24),
      due_at: hoursAfter(2 + 36),
      resolved_at: null,
    });
    // The two-hour kinds are the top of the queue.
    expect(await row('group_reports', two.reportId)).toMatchObject({
      target_kind: 'comment',
      comment_id: commentId,
      priority: 1,
      due_at: hoursAfter(2 + 2),
    });
    expect(await row('group_reports', three.reportId)).toMatchObject({
      target_kind: 'member',
      member_user_id: w.chitra,
      priority: 3,
      due_at: hoursAfter(2 + 168),
    });
  });

  it('validates the kind, category and details', async () => {
    for (const bad of [
      { kind: 'group', id: postId, category: 'spam' },
      { kind: 'post', id: postId, category: 'boring' },
      { kind: 'post', id: 'x', category: 'spam' },
      { kind: 'post', id: postId, category: 'spam', details: 'x'.repeat(1001) },
      null,
    ]) {
      expect((await rejection(report(w.ben, bad as object))).code).toBe('validation');
    }
  });

  it('only a member of the group can report, and only what is in it', async () => {
    const chitraM = await memberIdOf(w.groupId, w.chitra);
    for (const input of [
      { kind: 'post', id: postId, category: 'spam' },
      { kind: 'comment', id: commentId, category: 'spam' },
      { kind: 'member', id: chitraM, category: 'spam' },
      { kind: 'post', id: 2_000_000, category: 'spam' },
    ]) {
      expect((await rejection(report(w.dev, input))).code).toBe('not_found');
    }
    expect(
      (await rejection(report(w.chitra, { kind: 'member', id: chitraM, category: 'spam' }))).code,
    ).toBe('validation');
    expect((await getPool().query('SELECT 1 FROM group_reports')).rowCount).toBe(0);
  });

  it('holds a daily limit', async () => {
    await getPool().query(
      `INSERT INTO group_reports (group_id, reporter_user_id, target_kind, post_id, category, priority, ack_due_at, due_at, created_at)
       SELECT $1, $2, 'post', $3, 'spam', 3, $4, $4, $4 FROM generate_series(1, $5)`,
      [w.groupId, w.ben, postId, T0, REPORTS_PER_DAY],
    );
    expect(
      (await rejection(report(w.ben, { kind: 'post', id: postId, category: 'spam' }))).code,
    ).toBe('rate_limited');
  });
});

describe('the group’s own moderation', () => {
  it('the owner and moderators see open reports, never who made them; members do not', async () => {
    await report(w.chitra, {
      kind: 'comment',
      id: commentId,
      category: 'harassment',
      details: 'rude',
    });
    const list = await listGroupReports(w.ben, w.groupId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      targetKind: 'comment',
      targetId: commentId,
      postId,
      category: 'harassment',
      details: 'rude',
      excerpt: 'a comment by asha',
      authorName: 'Asha S.',
      canDismiss: true,
    });
    expect(JSON.stringify(list)).not.toMatch(/reporter|Chitra|example\.test/);
    expect((await rejection(listGroupReports(w.chitra, w.groupId))).code).toBe('forbidden');
    expect((await rejection(listGroupReports(w.dev, w.groupId))).code).toBe('not_found');
  });

  it('a moderator removes reported content: it leaves every view, is kept out of sight for 180 days, and the report is closed', async () => {
    const { reportId } = await report(w.asha, {
      kind: 'post',
      id: postId,
      category: 'false_claims',
    });
    expect((await rejection(resolveReport(w.chitra, reportId, 'remove'))).code).toBe('forbidden');
    expect((await rejection(resolveReport(w.dev, reportId, 'remove'))).code).toBe('not_found');
    await resolveReport(w.ben, reportId, 'remove', { now: hoursAfter(3) });
    expect((await listFeed(w.asha, w.groupId, {})).posts).toEqual([]);
    expect((await rejection(getPost(w.chitra, postId))).code).toBe('not_found');
    expect(await row('group_posts', postId)).toMatchObject({
      body: 'a post by chitra',
      removed_by: 'moderator',
      removed_by_user_id: w.ben,
      removal_reason: 'false_claims',
      removed_at: hoursAfter(3),
      purge_after: daysAfter(180 + 3 / 24),
      purged_at: null,
    });
    // The comment under it goes with it and is kept the same way.
    expect(await row('group_comments', commentId)).toMatchObject({
      body: 'a comment by asha',
      removed_by: 'moderator',
    });
    expect(await row('group_reports', reportId)).toMatchObject({
      resolution: 'content_removed',
      resolved_by_user_id: w.ben,
      resolved_at: hoursAfter(3),
    });
    expect(await listGroupReports(w.ben, w.groupId)).toEqual([]);
    expect((await rejection(resolveReport(w.ben, reportId, 'remove'))).code).toBe('not_found');
  });

  it('a moderator can dismiss an ordinary report, but not one of the two-hour kinds', async () => {
    const ordinary = await report(w.asha, { kind: 'post', id: postId, category: 'spam' });
    const urgent = await report(w.asha, { kind: 'post', id: postId, category: 'sexual_content' });
    await resolveReport(w.ben, ordinary.reportId, 'dismiss', { now: hoursAfter(3) });
    expect((await row('group_reports', ordinary.reportId)).resolution).toBe('no_action');
    expect((await rejection(resolveReport(w.ben, urgent.reportId, 'dismiss'))).code).toBe(
      'forbidden',
    );
    expect((await listGroupReports(w.ben, w.groupId))[0]).toMatchObject({ canDismiss: false });
    expect((await rejection(resolveReport(w.ben, urgent.reportId, 'ignore' as never))).code).toBe(
      'validation',
    );
  });

  it('a moderator cannot decide a report about their own words', async () => {
    const mine = (await createPost(w.ben, w.groupId, { body: 'by the moderator' }))
      .postId as number;
    const { reportId } = await report(w.chitra, { kind: 'post', id: mine, category: 'spam' });
    expect((await rejection(resolveReport(w.ben, reportId, 'dismiss'))).code).toBe('forbidden');
    await resolveReport(w.asha, reportId, 'dismiss');
  });

  it('removing a reported member ends their membership', async () => {
    const { reportId } = await report(w.asha, {
      kind: 'member',
      id: await memberIdOf(w.groupId, w.chitra),
      category: 'harassment',
    });
    await resolveReport(w.ben, reportId, 'remove', { now: hoursAfter(3) });
    expect(await getGroup(w.chitra, w.groupId)).toBeNull();
    expect((await row('group_reports', reportId)).resolution).toBe('member_removed');
  });

  it('a moderator can remove a post or a comment without a report; a member cannot', async () => {
    expect((await rejection(removeComment(w.chitra, commentId))).code).toBe('forbidden');
    expect((await rejection(removePost(w.dev, postId))).code).toBe('not_found');
    await removeComment(w.ben, commentId, { now: hoursAfter(3) });
    expect((await getPost(w.chitra, postId)).comments).toEqual([]);
    expect(await row('group_comments', commentId)).toMatchObject({
      body: 'a comment by asha',
      removed_by: 'moderator',
      removal_reason: 'moderator',
    });
    await removePost(w.asha, postId, { now: hoursAfter(3) });
    expect((await listFeed(w.chitra, w.groupId, {})).posts).toEqual([]);
  });

  it('an author who deletes reported words takes them out of view, but they are kept for the 180 days', async () => {
    await report(w.asha, { kind: 'post', id: postId, category: 'personal_data' });
    await deletePost(w.chitra, postId, { now: hoursAfter(3) });
    expect(await row('group_posts', postId)).toMatchObject({
      body: 'a post by chitra',
      removed_by: 'author',
      purged_at: null,
      purge_after: daysAfter(180 + 3 / 24),
    });
    // The comment nobody reported is blanked at once.
    expect((await row('group_comments', commentId)).body).toBe('');
  });
});

describe('the platform’s queue and takedowns', () => {
  it('lists open reports, the two-hour kinds first, with what is overdue', async () => {
    const slow = await report(
      w.asha,
      { kind: 'post', id: postId, category: 'spam' },
      hoursAfter(1),
    );
    const urgent = await report(
      w.ben,
      { kind: 'comment', id: commentId, category: 'child_safety' },
      hoursAfter(2),
    );
    const queue = await listReportQueue({ now: hoursAfter(26) });
    expect(queue.map((item) => item.reportId)).toEqual([urgent.reportId, slow.reportId]);
    expect(queue[0]).toMatchObject({
      priority: 1,
      category: 'child_safety',
      isAckOverdue: false,
      isOverdue: true,
      acknowledgedAt: null,
    });
    expect(queue[1]).toMatchObject({ priority: 3, isAckOverdue: true, isOverdue: false });
    // The queue is a list of work, not of people.
    expect(JSON.stringify(queue)).not.toMatch(/example\.test|a post by|a comment by/);
  });

  it('records who acknowledged a report and when, once', async () => {
    const { reportId } = await report(w.asha, { kind: 'post', id: postId, category: 'spam' });
    await acknowledgeReport(reportId, 'Grievance desk', { now: hoursAfter(5) });
    await acknowledgeReport(reportId, 'Someone else', { now: hoursAfter(9) });
    expect(await row('group_reports', reportId)).toMatchObject({
      acknowledged_at: hoursAfter(5),
      acknowledged_by: 'Grievance desk',
    });
    expect((await rejection(acknowledgeReport(2_000_000, 'Grievance desk'))).code).toBe(
      'not_found',
    );
    expect((await rejection(acknowledgeReport(reportId, ''))).code).toBe('validation');
  });

  it('a takedown hides the content at once and records who, when and why', async () => {
    const { reportId } = await report(w.asha, { kind: 'post', id: postId, category: 'illegal' });
    const result = await platformTakedown(
      {
        targetKind: 'post',
        targetId: postId,
        reasonCode: 'court_order',
        reference: 'Order 12 of 2026 (made up)',
        actorLabel: 'Grievance desk',
        reportId,
        receivedAt: hoursAfter(3),
      },
      { now: hoursAfter(4) },
    );
    expect(result).toMatchObject({ hoursAllowed: 3, actedWithinLimit: true });
    expect((await listFeed(w.asha, w.groupId, {})).posts).toEqual([]);
    expect(await row('group_posts', postId)).toMatchObject({
      body: 'a post by chitra',
      removed_by: 'platform',
      removed_by_user_id: null,
      removal_reason: 'court_order',
      purge_after: daysAfter(180 + 4 / 24),
    });
    expect(await row('group_takedowns', result.takedownId)).toMatchObject({
      group_id: w.groupId,
      target_kind: 'post',
      post_id: postId,
      reason_code: 'court_order',
      reference: 'Order 12 of 2026 (made up)',
      actor_label: 'Grievance desk',
      report_id: reportId,
      received_at: hoursAfter(3),
      acted_at: hoursAfter(4),
    });
    expect(await row('group_reports', reportId)).toMatchObject({
      resolution: 'content_removed',
      resolved_by_staff: 'Grievance desk',
      resolved_by_user_id: null,
    });
    // Late: more than the three hours a court order allows.
    const late = await platformTakedown(
      {
        targetKind: 'comment',
        targetId: commentId,
        reasonCode: 'court_order',
        actorLabel: 'Grievance desk',
        receivedAt: T0,
      },
      { now: hoursAfter(4) },
    );
    expect(late.actedWithinLimit).toBe(false);
  });

  it('can take down a whole group: nobody can open it afterwards', async () => {
    await platformTakedown(
      {
        targetKind: 'group',
        targetId: w.groupId,
        reasonCode: 'government_order',
        actorLabel: 'Grievance desk',
      },
      { now: hoursAfter(4) },
    );
    expect(await getGroup(w.asha, w.groupId)).toBeNull();
    expect(await listMyGroups(w.asha)).toEqual([]);
    expect((await rejection(listFeed(w.asha, w.groupId, {}))).code).toBe('not_found');
    expect((await rejection(getPost(w.asha, postId))).code).toBe('not_found');
  });

  it('refuses an unknown reason, a missing actor and a target that does not exist', async () => {
    const base = {
      targetKind: 'post',
      targetId: postId,
      reasonCode: 'terms',
      actorLabel: 'Grievance desk',
    };
    for (const bad of [
      { ...base, reasonCode: 'because' },
      { ...base, actorLabel: ' ' },
      { ...base, targetKind: 'member' },
    ]) {
      expect((await rejection(platformTakedown(bad as never))).code).toBe('validation');
    }
    expect(
      (await rejection(platformTakedown({ ...base, targetId: 2_000_000 } as never))).code,
    ).toBe('not_found');
  });
});

describe('the 180-day purge', () => {
  it('blanks removed text and the words of its reports once the time is up, and keeps the record that it happened', async () => {
    const { reportId } = await report(w.asha, {
      kind: 'post',
      id: postId,
      category: 'personal_data',
      details: 'names a person',
    });
    await resolveReport(w.ben, reportId, 'remove', { now: hoursAfter(3) });
    expect(await purgeRemovedContent({ now: daysAfter(179) })).toEqual({
      posts: 0,
      comments: 0,
      reports: 0,
    });
    expect((await row('group_posts', postId)).body).toBe('a post by chitra');

    expect(await purgeRemovedContent({ now: daysAfter(181) })).toEqual({
      posts: 1,
      comments: 1,
      reports: 1,
    });
    expect(await row('group_posts', postId)).toMatchObject({
      body: '',
      purged_at: daysAfter(181),
      removed_by: 'moderator',
      removal_reason: 'personal_data',
    });
    expect((await row('group_comments', commentId)).body).toBe('');
    expect(await row('group_reports', reportId)).toMatchObject({
      details: null,
      category: 'personal_data',
      resolution: 'content_removed',
    });
    expect(await purgeRemovedContent({ now: daysAfter(182) })).toEqual({
      posts: 0,
      comments: 0,
      reports: 0,
    });
  });
});
