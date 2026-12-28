'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addComment,
  askToRead,
  blockMember,
  createGroup,
  createInvite,
  createParty,
  createPost,
  deleteComment,
  deletePost,
  editPost,
  joinOpenGroup,
  joinWithInvite,
  leaveGroup,
  listFeed,
  listRecentPosts,
  removeComment,
  removeMember,
  removePost,
  reportContent,
  resolveReport,
  revokeInvite,
  setCountShown,
  setGroupProfile,
  setMemberRole,
  stopReading,
  transferOwnership,
  unblockMember,
  updateGroup,
  type PostPage,
  type SensitiveKind,
} from '@/modules/groups';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for candidate groups. Each one runs as the signed-in candidate
 * (`asCandidate` refuses anyone signed out and any hiring account), validates what the
 * browser sent, and leaves membership and role checks to the groups module, which makes
 * them against the database every time. A group the caller is not in, a group that does
 * not exist and a malformed id all get the same answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That was not found in your groups.');
  return id.data;
}
const refresh = () => revalidatePath('/groups', 'layout');

// --- groups and membership -----------------------------------------------------

export async function createGroupAction(
  input: unknown,
): Promise<ActionResult<{ groupId: number }>> {
  return asCandidate('groups.create_failed', async (user) => {
    const result = await createGroup(user.id, input);
    refresh();
    return result;
  });
}

export async function createPartyAction(name: unknown): Promise<ActionResult<{ groupId: number }>> {
  return asCandidate('groups.party_create_failed', async (user) => {
    const result = await createParty(user.id, { name });
    refresh();
    return result;
  });
}

export async function setCountShownAction(
  groupId: unknown,
  isShown: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.party_count_failed', async (user) => {
    await setCountShown(user.id, idOf(groupId), isShown);
    refresh();
    return {};
  });
}

export async function askToReadAction(groupId: unknown, pitchId: unknown): Promise<ActionResult> {
  return asCandidate('groups.party_share_failed', async (user) => {
    await askToRead(user.id, idOf(groupId), idOf(pitchId));
    refresh();
    return {};
  });
}

export async function stopReadingAction(readId: unknown): Promise<ActionResult> {
  return asCandidate('groups.party_stop_failed', async (user) => {
    await stopReading(user.id, idOf(readId));
    refresh();
    return {};
  });
}

export async function updateGroupAction(groupId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('groups.update_failed', async (user) => {
    await updateGroup(user.id, idOf(groupId), input);
    refresh();
    return {};
  });
}

export async function setGroupProfileAction(change: unknown): Promise<ActionResult> {
  return asCandidate('groups.profile_failed', async (user) => {
    const parsed = z
      .strictObject({ displayName: z.string().optional(), isDigestOn: z.boolean().optional() })
      .safeParse(change);
    if (!parsed.success) throw errors.validation('Check your display name and try again.');
    await setGroupProfile(user.id, parsed.data);
    refresh();
    return {};
  });
}

export async function joinOpenGroupAction(groupId: unknown): Promise<ActionResult> {
  return asCandidate('groups.join_failed', async (user) => {
    await joinOpenGroup(user.id, idOf(groupId));
    refresh();
    return {};
  });
}

export async function joinWithInviteAction(
  token: unknown,
): Promise<ActionResult<{ groupId: number }>> {
  return asCandidate('groups.join_invite_failed', async (user) => {
    const result = await joinWithInvite(user.id, typeof token === 'string' ? token : '');
    refresh();
    return result;
  });
}

export async function leaveGroupAction(
  groupId: unknown,
): Promise<ActionResult<{ closed: boolean }>> {
  return asCandidate('groups.leave_failed', async (user) => {
    const result = await leaveGroup(user.id, idOf(groupId));
    refresh();
    return result;
  });
}

// --- invite links ----------------------------------------------------------------

/** The link is returned once, here. Rolish keeps only its hash and cannot show it again. */
export async function createInviteAction(
  groupId: unknown,
  expiresInDays: unknown,
): Promise<ActionResult<{ path: string; expiresAt: Date | null }>> {
  return asCandidate('groups.invite_failed', async (user) => {
    const invite = await createInvite(user.id, idOf(groupId), {
      expiresInDays: expiresInDays ?? undefined,
    });
    refresh();
    return { path: `/groups/join/${invite.token}`, expiresAt: invite.expiresAt };
  });
}

export async function revokeInviteAction(
  groupId: unknown,
  inviteId: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.invite_revoke_failed', async (user) => {
    await revokeInvite(user.id, idOf(groupId), idOf(inviteId));
    refresh();
    return {};
  });
}

// --- members -----------------------------------------------------------------------

export async function setMemberRoleAction(
  groupId: unknown,
  memberId: unknown,
  role: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.role_failed', async (user) => {
    await setMemberRole(user.id, idOf(groupId), idOf(memberId), role as 'moderator' | 'member');
    refresh();
    return {};
  });
}

export async function transferOwnershipAction(
  groupId: unknown,
  memberId: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.transfer_failed', async (user) => {
    await transferOwnership(user.id, idOf(groupId), idOf(memberId));
    refresh();
    return {};
  });
}

export async function removeMemberAction(
  groupId: unknown,
  memberId: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.remove_member_failed', async (user) => {
    await removeMember(user.id, idOf(groupId), idOf(memberId));
    refresh();
    return {};
  });
}

export async function blockMemberAction(
  groupId: unknown,
  memberId: unknown,
  isBlocked: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.block_failed', async (user) => {
    if (isBlocked === false) await unblockMember(user.id, idOf(groupId), idOf(memberId));
    else await blockMember(user.id, idOf(groupId), idOf(memberId));
    refresh();
    return {};
  });
}

// --- posts and comments --------------------------------------------------------------

export async function createPostAction(
  groupId: unknown,
  input: unknown,
): Promise<ActionResult<{ postId: number | null; warnings: SensitiveKind[] }>> {
  return asCandidate('groups.post_failed', async (user) => {
    const result = await createPost(user.id, idOf(groupId), input);
    if (result.postId !== null) refresh();
    return result;
  });
}

export async function editPostAction(
  postId: unknown,
  input: unknown,
): Promise<ActionResult<{ saved: boolean; warnings: SensitiveKind[] }>> {
  return asCandidate('groups.post_edit_failed', async (user) => {
    const result = await editPost(user.id, idOf(postId), input);
    if (result.saved) refresh();
    return result;
  });
}

export async function deletePostAction(postId: unknown): Promise<ActionResult> {
  return asCandidate('groups.post_delete_failed', async (user) => {
    await deletePost(user.id, idOf(postId));
    refresh();
    return {};
  });
}

export async function addCommentAction(
  postId: unknown,
  input: unknown,
): Promise<ActionResult<{ commentId: number | null; warnings: SensitiveKind[] }>> {
  return asCandidate('groups.comment_failed', async (user) => {
    const result = await addComment(user.id, idOf(postId), input);
    if (result.commentId !== null) refresh();
    return result;
  });
}

export async function deleteCommentAction(commentId: unknown): Promise<ActionResult> {
  return asCandidate('groups.comment_delete_failed', async (user) => {
    await deleteComment(user.id, idOf(commentId));
    refresh();
    return {};
  });
}

/** Older posts: one group's when `groupId` is given, otherwise across the caller's groups. */
export async function loadOlderPostsAction(
  groupId: unknown,
  beforeId: unknown,
): Promise<ActionResult<{ page: PostPage }>> {
  return asCandidate('groups.feed_failed', async (user) => ({
    page:
      groupId === null
        ? await listRecentPosts(user.id, { beforeId })
        : await listFeed(user.id, idOf(groupId), { beforeId }),
  }));
}

// --- safety --------------------------------------------------------------------------

export async function reportAction(input: unknown): Promise<ActionResult> {
  return asCandidate('groups.report_failed', async (user) => {
    await reportContent(user.id, input);
    refresh();
    return {};
  });
}

export async function resolveReportAction(
  reportId: unknown,
  action: unknown,
): Promise<ActionResult> {
  return asCandidate('groups.report_resolve_failed', async (user) => {
    await resolveReport(user.id, idOf(reportId), action as 'remove' | 'dismiss');
    refresh();
    return {};
  });
}

export async function removePostAction(postId: unknown): Promise<ActionResult> {
  return asCandidate('groups.post_remove_failed', async (user) => {
    await removePost(user.id, idOf(postId));
    refresh();
    return {};
  });
}

export async function removeCommentAction(commentId: unknown): Promise<ActionResult> {
  return asCandidate('groups.comment_remove_failed', async (user) => {
    await removeComment(user.id, idOf(commentId));
    refresh();
    return {};
  });
}
