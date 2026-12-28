import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { addComment, createPost, reportContent, setMemberRole } from '@/modules/groups';
import { makeWorld, memberIdOf, type World } from '@/modules/groups/testing';
import { resetDatabase } from '@/test/db';

let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const actions = await import('./groups');

let w: World;
let postId: number;
let commentId: number;
let reportId: number;
let benM: number;
let inviteId: number;
type Result = { ok: boolean; error?: string };
const GROUP = { name: 'A new group', description: '', topics: [], joinMode: 'open' };

/** Every action, aimed at Asha's group and what is in it. */
const calls = (): [string, () => Promise<Result>][] => [
  ['update the group', () => actions.updateGroupAction(w.groupId, GROUP)],
  ['join an open group', () => actions.joinOpenGroupAction(w.groupId)],
  ['leave', () => actions.leaveGroupAction(w.groupId)],
  ['make an invite link', () => actions.createInviteAction(w.groupId, null)],
  ['revoke an invite link', () => actions.revokeInviteAction(w.groupId, inviteId)],
  ['change a role', () => actions.setMemberRoleAction(w.groupId, benM, 'member')],
  ['hand over the group', () => actions.transferOwnershipAction(w.groupId, benM)],
  ['remove a member', () => actions.removeMemberAction(w.groupId, benM)],
  ['block a member', () => actions.blockMemberAction(w.groupId, benM, true)],
  ['unblock a member', () => actions.blockMemberAction(w.groupId, benM, false)],
  ['post', () => actions.createPostAction(w.groupId, { body: 'hello' })],
  ['edit a post', () => actions.editPostAction(postId, { body: 'changed' })],
  ['delete a post', () => actions.deletePostAction(postId)],
  ['comment', () => actions.addCommentAction(postId, { body: 'hello' })],
  ['delete a comment', () => actions.deleteCommentAction(commentId)],
  ['read older posts', () => actions.loadOlderPostsAction(w.groupId, null)],
  ['report', () => actions.reportAction({ kind: 'post', id: postId, category: 'spam' })],
  ['decide a report', () => actions.resolveReportAction(reportId, 'remove')],
  ['remove a post', () => actions.removePostAction(postId)],
  ['show a weekly count', () => actions.setCountShownAction(w.groupId, true)],
  ['ask to read a page', () => actions.askToReadAction(w.groupId, 100)],
  ['stop sharing a page', () => actions.stopReadingAction(100)],
  ['remove a comment', () => actions.removeCommentAction(commentId)],
];
/** Actions that are not about one group. */
const general = (): [string, () => Promise<Result>][] => [
  ['create a group', () => actions.createGroupAction(GROUP)],
  ['start a search party', () => actions.createPartyAction('A few friends')],
  ['set a display name', () => actions.setGroupProfileAction({ displayName: 'Someone Else' })],
  ['join by invite link', () => actions.joinWithInviteAction(w.token)],
  ['read recent posts', () => actions.loadOlderPostsAction(null, null)],
];

const snapshot = async () => {
  const tables = [
    'groups',
    'group_members',
    'group_invites',
    'group_posts',
    'group_comments',
    'group_reports',
    'group_blocks',
    'group_profiles',
    'group_page_reads',
  ];
  const rows = await Promise.all(
    tables.map((table) => getPool().query(`SELECT * FROM ${table} ORDER BY id`)),
  );
  return JSON.stringify(rows.map((result) => result.rows));
};

beforeEach(async () => {
  await resetDatabase();
  w = await makeWorld();
  benM = await memberIdOf(w.groupId, w.ben);
  postId = (await createPost(w.ben, w.groupId, { body: 'a post by ben' })).postId as number;
  commentId = (await addComment(w.ben, postId, { body: 'a comment by ben' })).commentId as number;
  reportId = (await reportContent(w.asha, { kind: 'comment', id: commentId, category: 'spam' }))
    .reportId;
  inviteId = (
    (await getPool().query<{ id: number }>('SELECT id FROM group_invites')).rows[0] as {
      id: number;
    }
  ).id;
  signedIn = null;
});
afterAll(() => closeDb());

describe('every groups action', () => {
  it('is covered by these tests', () => {
    const tested = calls().length + general().length;
    // blockMemberAction and loadOlderPostsAction each appear twice above.
    expect(Object.keys(actions).length).toBe(tested - 2);
  });

  it('refuses someone who is not signed in', async () => {
    const before = await snapshot();
    for (const [name, call] of [...calls(), ...general()]) {
      const result = await call();
      expect(result, name).toEqual({ ok: false, error: 'Sign in to continue.' });
    }
    expect(await snapshot()).toBe(before);
  });

  it('refuses a hiring account, with a valid invite link or without', async () => {
    signedIn = { id: w.hira, kind: 'hiring' };
    const before = await snapshot();
    for (const [name, call] of [...calls(), ...general()]) {
      const result = await call();
      expect(result, name).toEqual({ ok: false, error: 'You do not have access to this.' });
    }
    expect(await snapshot()).toBe(before);
  });

  it('refuses a candidate who is not in the group: another person’s group is "not found"', async () => {
    signedIn = { id: w.dev, kind: 'candidate' };
    const before = await snapshot();
    for (const [name, call] of calls()) {
      const result = await call();
      expect(result.ok, name).toBe(false);
      expect(result.error, name).toMatch(/not found/i);
    }
    expect(await snapshot()).toBe(before);
  });

  it('refuses an ordinary member what only the owner, a moderator or the author may do', async () => {
    signedIn = { id: w.chitra, kind: 'candidate' };
    const before = await snapshot();
    const notForMembers = [
      'update the group',
      'make an invite link',
      'revoke an invite link',
      'change a role',
      'hand over the group',
      'remove a member',
      'edit a post',
      'delete a post',
      'delete a comment',
      'decide a report',
      'remove a post',
      'remove a comment',
    ];
    for (const [name, call] of calls().filter(([name]) => notForMembers.includes(name))) {
      const result = await call();
      expect(result.ok, name).toBe(false);
      expect(result.error, name).toMatch(/only|your own/i);
    }
    expect(await snapshot()).toBe(before);
  });

  it('treats malformed ids as not found', async () => {
    signedIn = { id: w.asha, kind: 'candidate' };
    for (const bad of ['100', 1.5, -1, null, undefined, { id: 1 }, 2 ** 40]) {
      for (const result of [
        await actions.updateGroupAction(bad, GROUP),
        await actions.leaveGroupAction(bad),
        await actions.deletePostAction(bad),
        await actions.addCommentAction(bad, { body: 'x' }),
        await actions.removeMemberAction(w.groupId, bad),
        await actions.resolveReportAction(bad, 'remove'),
        await actions.revokeInviteAction(w.groupId, bad),
      ]) {
        expect(result).toEqual({ ok: false, error: 'That was not found in your groups.' });
      }
    }
  });
});

describe('what the actions do for the right person', () => {
  it('the owner makes an invite link; a second candidate joins with it and posts', async () => {
    signedIn = { id: w.asha, kind: 'candidate' };
    const invite = await actions.createInviteAction(w.groupId, 7);
    expect(invite).toMatchObject({
      ok: true,
      path: expect.stringMatching(/^\/groups\/join\/[\w-]{43}$/),
    });
    signedIn = { id: w.dev, kind: 'candidate' };
    const token = (invite as { path: string }).path.split('/').pop();
    expect(await actions.joinWithInviteAction(token)).toEqual({ ok: true, groupId: w.groupId });
    expect(await actions.createPostAction(w.groupId, { body: 'Hello all' })).toMatchObject({
      ok: true,
      warnings: [],
    });
    expect(await actions.createPostAction(w.groupId, { body: 'call 98765 43210' })).toEqual({
      ok: true,
      postId: null,
      warnings: ['phone'],
    });
  });

  it('a moderator decides a report; the content leaves the feed', async () => {
    await setMemberRole(w.asha, w.groupId, await memberIdOf(w.groupId, w.chitra), 'moderator');
    signedIn = { id: w.chitra, kind: 'candidate' };
    expect(await actions.resolveReportAction(reportId, 'remove')).toEqual({ ok: true });
    const page = await actions.loadOlderPostsAction(w.groupId, null);
    expect(page.ok && page.page.posts[0]?.commentCount).toBe(0);
  });

  it('the display name action accepts nothing but a name and the email switch', async () => {
    signedIn = { id: w.asha, kind: 'candidate' };
    expect(
      (await actions.setGroupProfileAction({ displayName: 'Asha', employer: 'Tidewater' })).ok,
    ).toBe(false);
    expect(await actions.setGroupProfileAction({ displayName: 'Asha from Pune' })).toEqual({
      ok: true,
    });
  });
});
