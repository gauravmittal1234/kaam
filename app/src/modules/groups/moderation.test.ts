import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { untilSomeoneWaits, whileHolding } from '@/test/locks';
import { COMMENTS_PER_DAY, COMMENTS_SHOWN_MAX, POSTS_PER_DAY } from './constants';
import {
  acknowledgeReport,
  addComment,
  blockMember,
  createGroup,
  createInvite,
  createPost,
  deleteComment,
  deletePost,
  editPost,
  getGroup,
  getPost,
  joinWithInvite,
  leaveGroup,
  listGroupReports,
  listMembers,
  listReportQueue,
  platformDismissReport,
  platformRemoveMember,
  platformTakedown,
  purgeRemovedContent,
  removeMember,
  removePost,
  repairOwnerlessGroups,
  reportContent,
  resolveReport,
  revokeInvite,
  setMemberRole,
  unblockMember,
} from './index';
import { daysAfter, hoursAfter, makeWorld, memberIdOf, rejection, T0, type World } from './testing';

/** What the review of the groups found: reports that lose their words or their way, and races. */

let w: World;
let postId: number;
let commentId: number;
const one = async (sql: string, values: unknown[]) =>
  (await getPool().query(sql, values)).rows[0] as Record<string, unknown>;
const reportRow = (id: number) => one('SELECT * FROM group_reports WHERE id = $1', [id]);
const report = async (userId: number, input: object, at = hoursAfter(2)) =>
  (await reportContent(userId, input, { now: at })).reportId;
const queueIds = async (at = hoursAfter(3)) =>
  (await listReportQueue({ now: at })).map((row) => row.reportId);

beforeEach(async () => {
  await resetDatabase();
  w = await makeWorld();
  await setMemberRole(w.asha, w.groupId, await memberIdOf(w.groupId, w.ben), 'moderator');
  postId = (
    await createPost(w.chitra, w.groupId, { body: 'the first words' }, { now: hoursAfter(1) })
  ).postId as number;
  commentId = (await addComment(w.asha, postId, { body: 'a comment' }, { now: hoursAfter(1) }))
    .commentId as number;
});
afterAll(() => closeDb());

describe('the reported words', () => {
  it('are kept with the report, and shown to the moderators as they were reported', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'personal_data' });
    expect((await reportRow(id)).reported_text).toBe('the first words');
    // Whatever becomes of the post, the moderators judge what was reported.
    await getPool().query(`UPDATE group_posts SET body = 'hello' WHERE id = $1`, [postId]);
    expect((await listGroupReports(w.asha, w.groupId))[0]?.excerpt).toBe('the first words');
  });

  it('cannot be edited by their author while a report is open, and can again once it is decided', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'spam' });
    const refused = await rejection(editPost(w.chitra, postId, { body: 'hello' }));
    expect(refused).toMatchObject({ code: 'conflict' });
    expect((await getPost(w.asha, postId)).post.body).toBe('the first words');
    await resolveReport(w.asha, id, 'dismiss');
    expect(await editPost(w.chitra, postId, { body: 'hello' })).toMatchObject({ saved: true });
  });

  it('are not blanked by a delete that happens while the report is being made', async () => {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM group_posts WHERE id = $1 FOR UPDATE', [postId]);
      const reporting = report(w.ben, { kind: 'post', id: postId, category: 'spam' }).then(
        () => 'reported',
        (error: { code?: string }) => error.code,
      );
      await untilSomeoneWaits();
      await client.query(
        `UPDATE group_posts SET body = '', removed_at = now(), removed_by = 'author' WHERE id = $1`,
        [postId],
      );
      await client.query('COMMIT');
      // Too late: there is nothing left to report, and no empty report is left behind.
      expect(await reporting).toBe('not_found');
    } finally {
      client.release();
    }
    expect(await queueIds()).toEqual([]);
  });
});

describe('the most serious reports stay with Rolish', () => {
  it('when the author deletes what was reported', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'child_safety' });
    await acknowledgeReport(id, 'Staff A', { now: hoursAfter(2) });
    await deletePost(w.chitra, postId, { now: hoursAfter(2) });
    expect(await listGroupReports(w.asha, w.groupId)).toEqual([]);
    const [row] = await listReportQueue({ now: hoursAfter(5) });
    expect(row).toMatchObject({ reportId: id, isContentGone: true, isOverdue: true });
  });

  it('when a comment is deleted by its author, or a moderator removes the post, their own included', async () => {
    const onComment = await report(w.ben, {
      kind: 'comment',
      id: commentId,
      category: 'sexual_content',
    });
    await deleteComment(w.asha, commentId, { now: hoursAfter(2) });
    const bens = (await createPost(w.ben, w.groupId, { body: 'by ben' }, { now: hoursAfter(2) }))
      .postId as number;
    const onBen = await report(w.chitra, { kind: 'post', id: bens, category: 'impersonation' });
    await removePost(w.ben, bens, { now: hoursAfter(2) });
    for (const id of [onComment, onBen]) await acknowledgeReport(id, 'Staff A');
    expect((await queueIds()).sort()).toEqual([onComment, onBen].sort());
  });

  it('until Rolish takes the content down or says there is nothing to do, and that is recorded', async () => {
    const first = await report(w.ben, { kind: 'post', id: postId, category: 'child_safety' });
    const second = await report(w.ben, {
      kind: 'comment',
      id: commentId,
      category: 'child_safety',
    });
    for (const id of [first, second]) await acknowledgeReport(id, 'Staff A');
    await deletePost(w.chitra, postId, { now: hoursAfter(2) });
    await platformTakedown(
      { targetKind: 'post', targetId: postId, reasonCode: 'child_safety', actorLabel: 'Staff A' },
      { now: hoursAfter(3) },
    );
    expect(await queueIds()).toEqual([]);
    expect(await reportRow(first)).toMatchObject({
      platform_handled_by: 'Staff A',
      platform_outcome: 'content_removed',
      // Who took it out of the group first stays on record.
      resolved_by_user_id: w.chitra,
    });
  });

  it('and any report stays in the queue until the reporter has been told it was received', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'spam' });
    await resolveReport(w.asha, id, 'dismiss', { now: hoursAfter(2) });
    const [row] = await listReportQueue({ now: hoursAfter(30) });
    expect(row).toMatchObject({ reportId: id, isAckOverdue: true, isOverdue: false });
    await acknowledgeReport(id, 'Staff A');
    expect(await queueIds()).toEqual([]);
  });
});

describe('what Rolish can do with a report', () => {
  it('close it with nothing to do, a two-hour kind included', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'impersonation' });
    await acknowledgeReport(id, 'Staff A');
    await platformDismissReport(id, 'Staff A', { now: hoursAfter(3) });
    expect(await queueIds()).toEqual([]);
    expect(await reportRow(id)).toMatchObject({
      resolution: 'no_action',
      resolved_by_staff: 'Staff A',
      platform_outcome: 'no_action',
      platform_handled_by: 'Staff A',
    });
    expect((await getPost(w.asha, postId)).post.body).toBe('the first words');
    expect(await rejection(platformDismissReport(id, 'Staff A'))).toMatchObject({
      code: 'not_found',
    });
    expect(await rejection(platformDismissReport(id, ' '))).toMatchObject({ code: 'validation' });
  });

  it('remove a reported member, on the record; an owner is replaced', async () => {
    const id = await report(w.ben, {
      kind: 'member',
      id: await memberIdOf(w.groupId, w.asha),
      category: 'impersonation',
    });
    await acknowledgeReport(id, 'Staff A');
    await platformRemoveMember(
      { reportId: id, reasonCode: 'impersonation', actorLabel: 'Staff A' },
      { now: hoursAfter(3) },
    );
    expect(await getGroup(w.asha, w.groupId)).toBeNull();
    expect((await getGroup(w.ben, w.groupId))?.role).toBe('owner');
    expect(await queueIds()).toEqual([]);
    expect(await reportRow(id)).toMatchObject({ platform_outcome: 'member_removed' });
    expect(await one('SELECT * FROM group_takedowns WHERE report_id = $1', [id])).toMatchObject({
      target_kind: 'member',
      member_user_id: w.asha,
      actor_label: 'Staff A',
      reason_code: 'impersonation',
    });
    const onPost = await report(w.ben, { kind: 'post', id: postId, category: 'spam' });
    expect(
      await rejection(
        platformRemoveMember({ reportId: onPost, reasonCode: 'terms', actorLabel: 'Staff A' }),
      ),
    ).toMatchObject({ code: 'not_found' });
  });
});

describe('the 180 days', () => {
  const texts = async () =>
    (
      await getPool().query<{ t: string | null }>(
        `SELECT body AS t FROM group_posts UNION ALL SELECT body FROM group_comments
         UNION ALL SELECT details FROM group_reports UNION ALL SELECT reported_text FROM group_reports`,
      )
    ).rows
      .map((row) => row.t)
      .filter(Boolean);

  it('cover everything in a group that is taken down, and then it is really gone', async () => {
    const id = await report(w.ben, {
      kind: 'post',
      id: postId,
      category: 'harassment',
      details: 'the words of the reporter',
    });
    await acknowledgeReport(id, 'Staff A');
    await platformTakedown(
      {
        targetKind: 'group',
        targetId: w.groupId,
        reasonCode: 'court_order',
        actorLabel: 'Staff A',
      },
      { now: hoursAfter(3) },
    );
    expect(await queueIds()).toEqual([]);
    await purgeRemovedContent({ now: daysAfter(179) });
    expect((await texts()).sort()).toEqual(
      ['a comment', 'the first words', 'the first words', 'the words of the reporter'].sort(),
    );
    await purgeRemovedContent({ now: daysAfter(181) });
    expect(await texts()).toEqual([]);
  });

  it('cover a group that closes when its last member leaves', async () => {
    for (const userId of [w.ben, w.chitra, w.asha]) {
      await leaveGroup(userId, w.groupId, { now: hoursAfter(4) });
    }
    await purgeRemovedContent({ now: daysAfter(179) });
    expect((await texts()).length).toBe(2);
    await purgeRemovedContent({ now: daysAfter(181) });
    expect(await texts()).toEqual([]);
  });

  it('cover a group that closed before Rolish did this', async () => {
    await getPool().query('UPDATE groups SET deleted_at = $2 WHERE id = $1', [w.groupId, T0]);
    await purgeRemovedContent({ now: daysAfter(100) });
    expect((await texts()).length).toBe(2);
    await purgeRemovedContent({ now: daysAfter(181) });
    expect(await texts()).toEqual([]);
  });

  it('cover the words of a dismissed report about something still in place', async () => {
    const id = await report(w.ben, {
      kind: 'post',
      id: postId,
      category: 'spam',
      details: 'the words of the reporter',
    });
    await resolveReport(w.asha, id, 'dismiss', { now: hoursAfter(3) });
    await purgeRemovedContent({ now: daysAfter(179) });
    expect(await reportRow(id)).toMatchObject({ details: 'the words of the reporter' });
    await purgeRemovedContent({ now: daysAfter(181) });
    expect(await reportRow(id)).toMatchObject({ details: null, reported_text: null });
    expect((await getPost(w.asha, postId)).post.body).toBe('the first words');
  });

  it('do not run out on a two-hour report Rolish has not decided', async () => {
    const id = await report(w.ben, { kind: 'post', id: postId, category: 'child_safety' });
    await deletePost(w.chitra, postId, { now: hoursAfter(2) });
    await purgeRemovedContent({ now: daysAfter(400) });
    expect(await reportRow(id)).toMatchObject({ reported_text: 'the first words' });
  });
});

describe('a post with more comments than one page', () => {
  it('shows the newest, and the earlier ones a page at a time', async () => {
    await getPool().query(
      `INSERT INTO group_comments (post_id, group_id, author_user_id, body)
       SELECT $1, $2, $3, 'comment ' || n FROM generate_series(1, $4::int) n`,
      [postId, w.groupId, w.ben, COMMENTS_SHOWN_MAX + 4],
    );
    const newest = await getPost(w.chitra, postId);
    expect(newest.comments).toHaveLength(COMMENTS_SHOWN_MAX);
    expect(newest.comments.at(-1)?.body).toBe(`comment ${COMMENTS_SHOWN_MAX + 4}`);
    expect(newest.comments[0]?.body).toBe('comment 5');
    expect(newest.post.commentCount).toBe(COMMENTS_SHOWN_MAX + 5);
    const earlier = await getPost(w.chitra, postId, { beforeCommentId: newest.earlierBeforeId });
    expect(earlier.comments.map((row) => row.body)).toEqual([
      'a comment',
      'comment 1',
      'comment 2',
      'comment 3',
      'comment 4',
    ]);
    expect(earlier.earlierBeforeId).toBeNull();
  });
});

describe('daily limits hold for requests made at the same moment', () => {
  it('posts to two groups', async () => {
    const other = (
      await createGroup(w.chitra, {
        name: 'Another',
        description: '',
        topics: [],
        joinMode: 'open',
      })
    ).groupId;
    await getPool().query(
      `INSERT INTO group_posts (group_id, author_user_id, body, created_at)
       SELECT $1, $2, 'x', $3 FROM generate_series(1, $4::int)`,
      [w.groupId, w.chitra, hoursAfter(1), POSTS_PER_DAY - 2],
    );
    const results = await Promise.allSettled(
      [w.groupId, other, w.groupId, other].map((groupId) =>
        createPost(w.chitra, groupId, { body: 'again' }, { now: hoursAfter(2) }),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('comments on two posts', async () => {
    const posts = [postId];
    for (let n = 0; n < 3; n += 1) {
      posts.push(
        (await createPost(w.asha, w.groupId, { body: 'post' }, { now: hoursAfter(1) }))
          .postId as number,
      );
    }
    await getPool().query(
      `INSERT INTO group_comments (post_id, group_id, author_user_id, body, created_at)
       SELECT $1, $2, $3, 'x', $4 FROM generate_series(1, $5::int)`,
      [postId, w.groupId, w.ben, hoursAfter(1), COMMENTS_PER_DAY - 1],
    );
    const results = await Promise.allSettled(
      posts.map((id) => addComment(w.ben, id, { body: 'again' }, { now: hoursAfter(2) })),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });
});

describe('someone who has left', () => {
  it('can be blocked and unblocked from what they wrote', async () => {
    await leaveGroup(w.chitra, w.groupId);
    const author = (await getPost(w.asha, postId)).post.authorMemberId as number;
    expect(author).toBe(await memberIdOf(w.groupId, w.chitra));
    await blockMember(w.asha, w.groupId, author);
    expect((await getPost(w.asha, postId)).post).toMatchObject({ isHidden: true, body: null });
    await unblockMember(w.asha, w.groupId, author);
    expect((await getPost(w.asha, postId)).post.isHidden).toBe(false);
    // The caller must still be in the group themselves.
    expect(await rejection(blockMember(w.dev, w.groupId, author))).toMatchObject({
      code: 'not_found',
    });
  });
});

describe('invite links', () => {
  it('admit nobody once revoked, even someone already joining', async () => {
    const { token, inviteId } = await createInvite(w.asha, w.groupId, {});
    let joining: Promise<string | undefined>;
    await whileHolding(`group:${w.groupId}`, async (client) => {
      joining = joinWithInvite(w.dev, token).then(
        () => 'joined',
        (error: { code?: string }) => error.code,
      );
      await untilSomeoneWaits();
      await client.query('UPDATE group_invites SET revoked_at = now() WHERE id = $1', [inviteId]);
    });
    expect(await joining!).toBe('not_found');
    expect((await listMembers(w.asha, w.groupId)).length).toBe(3);
  });

  it('made by a moderator stop when they are no longer one', async () => {
    const works = async (token: string) =>
      joinWithInvite(w.dev, token).then(
        () => true,
        () => false,
      );
    const benM = await memberIdOf(w.groupId, w.ben);
    const first = await createInvite(w.ben, w.groupId, {});
    await setMemberRole(w.asha, w.groupId, benM, 'member');
    expect(await works(first.token)).toBe(false);
    await setMemberRole(w.asha, w.groupId, benM, 'moderator');
    const second = await createInvite(w.ben, w.groupId, {});
    await removeMember(w.asha, w.groupId, benM);
    expect(await works(second.token)).toBe(false);
    // The owner's own link is untouched.
    expect(await works(w.token)).toBe(true);
    await revokeInvite(
      w.asha,
      w.groupId,
      (await one('SELECT min(id) AS id FROM group_invites', [])).id as number,
    );
  });
});

describe('a group without an owner', () => {
  const owners = async () =>
    (
      await getPool().query<{ user_id: number }>(
        `SELECT user_id FROM group_members
         WHERE group_id = $1 AND role = 'owner' AND left_at IS NULL AND removed_at IS NULL`,
        [w.groupId],
      )
    ).rows.map((row) => row.user_id);

  it('gets one owner, not two, when two repairs run at once', async () => {
    await getPool().query(`UPDATE group_members SET role = 'member' WHERE user_id = $1`, [w.asha]);
    const results = await Promise.all([
      repairOwnerlessGroups(),
      repairOwnerlessGroups(),
      repairOwnerlessGroups(),
    ]);
    expect(results.reduce((sum, result) => sum + result.promoted, 0)).toBe(1);
    expect(await owners()).toHaveLength(1);
  });

  it('is one whose owner closed their account', async () => {
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [w.asha]);
    expect(await repairOwnerlessGroups()).toEqual({ promoted: 1, closed: 0 });
    expect(await owners()).toEqual([w.ben]);
    expect(await repairOwnerlessGroups()).toEqual({ promoted: 0, closed: 0 });
  });
});
