import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { COMMENT_MAX_CHARS, POST_MAX_CHARS, POSTS_PER_DAY } from './constants';
import {
  addComment,
  blockMember,
  createPost,
  deleteComment,
  deletePost,
  editPost,
  getPost,
  leaveGroup,
  listFeed,
  listMyGroups,
  listRecentPosts,
  markGroupRead,
  removeMember,
} from './index';
import { hoursAfter, makeWorld, memberIdOf, rejection, T0, type World } from './testing';

let w: World;
const post = async (userId: number, body: string, at = hoursAfter(1)) =>
  (await createPost(userId, w.groupId, { body }, { now: at })).postId as number;
const stored = async (table: 'group_posts' | 'group_comments', id: number) =>
  (await getPool().query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0] as Record<
    string,
    unknown
  >;

beforeEach(async () => {
  await resetDatabase();
  w = await makeWorld();
});
afterAll(() => closeDb());

describe('posting', () => {
  it('a member posts plain text; other members see it with the author’s display name', async () => {
    const body =
      'Tidewater Pay (fictional) is hiring PMs.\n\nSee https://jobs.example.org/roles/7 <b>bold</b>';
    const postId = await post(w.ben, body);
    const feed = await listFeed(w.asha, w.groupId, {});
    expect(feed.posts).toHaveLength(1);
    expect(feed.posts[0]).toMatchObject({
      postId,
      authorName: 'Ben E.',
      isYours: false,
      isHidden: false,
      // Stored and returned exactly as typed: the page shows it as text.
      body,
      sharedRole: null,
      commentCount: 0,
      editedAt: null,
    });
    expect(feed.posts[0]?.authorMemberId).toBe(await memberIdOf(w.groupId, w.ben));
    expect((await listFeed(w.ben, w.groupId, {})).posts[0]?.isYours).toBe(true);
    // Nothing that identifies the author beyond the display name.
    expect(JSON.stringify(feed)).not.toMatch(/example\.test|authorUserId|email/);
  });

  it('refuses empty and over-long text, and text that is not text', async () => {
    for (const body of ['', '   \n ', 'x'.repeat(POST_MAX_CHARS + 1), 42, null, { html: '<p>' }]) {
      expect((await rejection(createPost(w.ben, w.groupId, { body }, { now: T0 }))).code).toBe(
        'validation',
      );
    }
    expect((await rejection(createPost(w.ben, w.groupId, null, { now: T0 }))).code).toBe(
      'validation',
    );
  });

  it('warns, without posting, when the text looks like it holds personal details; posts once confirmed', async () => {
    const body = 'The recruiter is on 98765 43210 and hr@tidewater.example';
    const first = await createPost(w.ben, w.groupId, { body }, { now: T0 });
    expect(first).toEqual({ postId: null, warnings: ['phone', 'email'] });
    expect((await listFeed(w.asha, w.groupId, {})).posts).toEqual([]);
    const second = await createPost(w.ben, w.groupId, { body, confirmed: true }, { now: T0 });
    expect(second.postId).toEqual(expect.any(Number));
    expect((await listFeed(w.asha, w.groupId, {})).posts).toHaveLength(1);
  });

  it('holds a daily limit across groups', async () => {
    await getPool().query(
      `INSERT INTO group_posts (group_id, author_user_id, body, created_at)
       SELECT $1, $2, 'filler', $3 FROM generate_series(1, $4)`,
      [w.groupId, w.ben, T0, POSTS_PER_DAY],
    );
    expect(
      (await rejection(createPost(w.ben, w.groupId, { body: 'one more' }, { now: hoursAfter(2) })))
        .code,
    ).toBe('rate_limited');
    await createPost(w.ben, w.groupId, { body: 'next day' }, { now: hoursAfter(25) });
    await createPost(w.chitra, w.groupId, { body: 'someone else' }, { now: hoursAfter(2) });
  });

  it('non-members, removed members and people who left can neither post nor read', async () => {
    const postId = await post(w.ben, 'hello');
    await removeMember(w.asha, w.groupId, await memberIdOf(w.groupId, w.chitra));
    for (const outsider of [w.dev, w.chitra]) {
      expect((await rejection(createPost(outsider, w.groupId, { body: 'hi' }))).code).toBe(
        'not_found',
      );
      expect((await rejection(listFeed(outsider, w.groupId, {}))).code).toBe('not_found');
      expect((await rejection(getPost(outsider, postId))).code).toBe('not_found');
      expect((await rejection(addComment(outsider, postId, { body: 'hi' }))).code).toBe(
        'not_found',
      );
      expect((await rejection(editPost(outsider, postId, { body: 'mine now' }))).code).toBe(
        'not_found',
      );
      expect((await rejection(deletePost(outsider, postId))).code).toBe('not_found');
      expect((await rejection(markGroupRead(outsider, w.groupId))).code).toBe('not_found');
      expect((await listRecentPosts(outsider, {})).posts).toEqual([]);
    }
    await leaveGroup(w.ben, w.groupId);
    expect((await rejection(editPost(w.ben, postId, { body: 'after leaving' }))).code).toBe(
      'not_found',
    );
    expect((await rejection(getPost(w.ben, 2_000_000))).code).toBe('not_found');
  });
});

describe('editing and deleting your own post', () => {
  it('only the author can edit; the edit is marked', async () => {
    const postId = await post(w.ben, 'first');
    expect((await rejection(editPost(w.asha, postId, { body: 'not mine' }))).code).toBe(
      'forbidden',
    );
    expect(await editPost(w.ben, postId, { body: 'second' }, { now: hoursAfter(2) })).toEqual({
      saved: true,
      warnings: [],
    });
    const { post: view } = await getPost(w.asha, postId);
    expect(view).toMatchObject({ body: 'second', editedAt: hoursAfter(2) });
    expect(await editPost(w.ben, postId, { body: 'PAN ABCDE1234F' })).toEqual({
      saved: false,
      warnings: ['pan'],
    });
    expect((await getPost(w.asha, postId)).post.body).toBe('second');
  });

  it('deleting removes the post and its comments from every view, and its text from the database', async () => {
    const postId = await post(w.ben, 'to be deleted');
    const { commentId } = await addComment(
      w.asha,
      postId,
      { body: 'a reply' },
      { now: hoursAfter(2) },
    );
    expect((await rejection(deletePost(w.asha, postId))).code).toBe('forbidden');
    await deletePost(w.ben, postId, { now: hoursAfter(3) });
    expect((await listFeed(w.asha, w.groupId, {})).posts).toEqual([]);
    expect((await listRecentPosts(w.asha, {})).posts).toEqual([]);
    expect((await rejection(getPost(w.asha, postId))).code).toBe('not_found');
    expect((await rejection(addComment(w.asha, postId, { body: 'late' }))).code).toBe('not_found');
    expect((await rejection(editPost(w.ben, postId, { body: 'undo' }))).code).toBe('not_found');
    expect(await stored('group_posts', postId)).toMatchObject({
      body: '',
      removed_by: 'author',
      removed_at: hoursAfter(3),
      purged_at: hoursAfter(3),
    });
    expect(await stored('group_comments', commentId as number)).toMatchObject({
      body: '',
      removed_by: 'author',
    });
    // Deleting twice is "not found", not an error page.
    expect((await rejection(deletePost(w.ben, postId))).code).toBe('not_found');
  });
});

describe('comments', () => {
  it('members comment; the post shows them oldest first with a true count', async () => {
    const postId = await post(w.ben, 'question');
    await addComment(w.asha, postId, { body: 'first' }, { now: hoursAfter(2) });
    const { commentId } = await addComment(
      w.chitra,
      postId,
      { body: 'second' },
      { now: hoursAfter(3) },
    );
    const view = await getPost(w.ben, postId);
    expect(view.comments.map((c) => [c.authorName, c.body, c.isYours])).toEqual([
      ['Asha S.', 'first', false],
      ['Chitra S.', 'second', false],
    ]);
    expect(view.post.commentCount).toBe(2);
    expect(view.group).toMatchObject({ groupId: w.groupId, role: 'member' });
    expect((await listFeed(w.ben, w.groupId, {})).posts[0]?.commentCount).toBe(2);

    expect((await rejection(deleteComment(w.ben, commentId as number))).code).toBe('forbidden');
    expect((await rejection(deleteComment(w.dev, commentId as number))).code).toBe('not_found');
    await deleteComment(w.chitra, commentId as number, { now: hoursAfter(4) });
    const after = await getPost(w.ben, postId);
    expect(after.comments.map((c) => c.body)).toEqual(['first']);
    expect(after.post.commentCount).toBe(1);
    expect((await stored('group_comments', commentId as number)).body).toBe('');
  });

  it('refuses empty and over-long comments and warns on personal details', async () => {
    const postId = await post(w.ben, 'question');
    for (const body of ['', 'x'.repeat(COMMENT_MAX_CHARS + 1), 7]) {
      expect((await rejection(addComment(w.asha, postId, { body }))).code).toBe('validation');
    }
    expect(await addComment(w.asha, postId, { body: 'mail me: a@example.org' })).toEqual({
      commentId: null,
      warnings: ['email'],
    });
  });
});

describe('the feed', () => {
  it('is newest first and comes in pages', async () => {
    await getPool().query(
      `INSERT INTO group_posts (group_id, author_user_id, body, created_at)
       SELECT $1, $2, 'post ' || n, $3::timestamptz + (n || ' minutes')::interval
       FROM generate_series(1, 45) AS n`,
      [w.groupId, w.ben, T0],
    );
    const one = await listFeed(w.asha, w.groupId, {});
    expect(one.posts).toHaveLength(20);
    expect(one.posts[0]?.body).toBe('post 45');
    const two = await listFeed(w.asha, w.groupId, { beforeId: one.nextBeforeId });
    expect(two.posts[0]?.body).toBe('post 25');
    const three = await listFeed(w.asha, w.groupId, { beforeId: two.nextBeforeId });
    expect(three.posts).toHaveLength(5);
    expect(three.nextBeforeId).toBeNull();
    // A cursor that is not a number is the first page, not an error.
    expect((await listFeed(w.asha, w.groupId, { beforeId: 'abc' })).posts[0]?.body).toBe('post 45');
  });

  it('hides a blocked member’s words from the person who blocked them, and nobody else', async () => {
    const postId = await post(w.ben, 'from ben');
    await addComment(w.ben, postId, { body: 'ben again' }, { now: hoursAfter(2) });
    await blockMember(w.asha, w.groupId, await memberIdOf(w.groupId, w.ben));
    const seen = await getPost(w.asha, postId);
    expect(seen.post).toMatchObject({ isHidden: true, body: null, authorName: 'Ben E.' });
    expect(seen.comments[0]).toMatchObject({ isHidden: true, body: null });
    expect((await listFeed(w.asha, w.groupId, {})).posts[0]?.body).toBeNull();
    expect((await getPost(w.chitra, postId)).post.body).toBe('from ben');
  });

  it('recent posts across your groups carry the group’s name, and only your groups', async () => {
    await post(w.ben, 'in the group');
    const recent = await listRecentPosts(w.asha, {});
    expect(recent.posts).toHaveLength(1);
    expect(recent.posts[0]).toMatchObject({
      body: 'in the group',
      groupName: 'Product managers, Bengaluru',
    });
    expect((await listRecentPosts(w.dev, {})).posts).toEqual([]);
  });
});

describe('unread', () => {
  it('a group is unread for others after a post, not for its author, until they open it', async () => {
    const unread = async (userId: number) => (await listMyGroups(userId))[0]?.hasUnread;
    expect(await unread(w.asha)).toBe(false);
    const postId = await post(w.ben, 'news', hoursAfter(1));
    expect(await unread(w.ben)).toBe(false);
    expect(await unread(w.asha)).toBe(true);
    await markGroupRead(w.asha, w.groupId, { now: hoursAfter(2) });
    expect(await unread(w.asha)).toBe(false);
    await addComment(w.chitra, postId, { body: 'reply' }, { now: hoursAfter(3) });
    expect(await unread(w.asha)).toBe(true);
    expect(await unread(w.chitra)).toBe(false);
  });
});
