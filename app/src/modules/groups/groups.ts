import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { assertCandidate, assertRole, GROUP_NOT_FOUND, requireMembership } from './access';
import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_MIN,
  GROUP_DESCRIPTION_MAX,
  GROUP_MAX_MEMBERS,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  GROUP_TOPICS,
  GROUP_TOPICS_MAX,
  GROUPS_CREATED_PER_DAY,
  GROUPS_PER_CANDIDATE,
  INVITE_EXPIRY_DAYS,
  INVITE_TOKEN_BYTES,
  INVITES_LIVE_PER_GROUP,
  JOIN_MODES,
  PARTY_INVITE_DAYS,
  PARTY_MAX_MEMBERS,
  OPEN_GROUPS_PAGE_SIZE,
  type GroupTopic,
  type JoinMode,
  type MemberRole,
} from './constants';
import { handOver } from './hand-over';
import * as q from './queries';
import { cleanLine, cleanText, defaultDisplayName } from './text';

/** Groups, members, invite links and blocks. Every function starts by refusing a non-candidate. */

const DAY_MS = 86_400_000;
type Clock = { now?: Date };

// --- input -------------------------------------------------------------------

const groupSchema = z.object({
  name: z.string(),
  description: z.string().optional().default(''),
  topics: z.array(z.enum(GROUP_TOPICS)).max(GROUP_TOPICS_MAX).optional().default([]),
  joinMode: z.enum(JOIN_MODES),
});

function parseGroupInput(input: unknown): q.GroupInput {
  const parsed = groupSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(
      `Give the group a name, up to ${GROUP_TOPICS_MAX} topics from the list, and say whether it is open or invite-only.`,
    );
  }
  const name = cleanLine(parsed.data.name, GROUP_NAME_MAX);
  if (!name || name.length < GROUP_NAME_MIN) {
    throw errors.validation(
      `The group’s name must be ${GROUP_NAME_MIN} to ${GROUP_NAME_MAX} characters.`,
    );
  }
  const description =
    parsed.data.description.trim() === ''
      ? ''
      : cleanText(parsed.data.description, GROUP_DESCRIPTION_MAX);
  if (description === null) {
    throw errors.validation(`The description can be up to ${GROUP_DESCRIPTION_MAX} characters.`);
  }
  return {
    name,
    description,
    topics: [...new Set(parsed.data.topics)],
    joinMode: parsed.data.joinMode,
  };
}

// --- profiles ----------------------------------------------------------------

export interface GroupProfile {
  displayName: string;
  isDigestOn: boolean;
}

/** The name the caller is shown by in groups, and whether they get the activity digest. */
export async function getGroupProfile(userId: number): Promise<GroupProfile> {
  const account = await assertCandidate(userId);
  const profile = await q.loadProfile(userId);
  return profile ?? { displayName: defaultDisplayName(account.displayName), isDigestOn: true };
}

export async function setGroupProfile(
  userId: number,
  change: { displayName?: unknown; isDigestOn?: unknown },
): Promise<void> {
  const account = await assertCandidate(userId);
  let displayName: string | undefined;
  if (change?.displayName !== undefined) {
    const name = cleanLine(change.displayName, DISPLAY_NAME_MAX);
    if (!name || name.length < DISPLAY_NAME_MIN || name.includes('@')) {
      throw errors.validation(
        `Your display name must be ${DISPLAY_NAME_MIN} to ${DISPLAY_NAME_MAX} characters and cannot be an email address.`,
      );
    }
    displayName = name;
  }
  if (change?.isDigestOn !== undefined && typeof change.isDigestOn !== 'boolean') {
    throw errors.validation('Choose on or off.');
  }
  const isDigestOn = change?.isDigestOn as boolean | undefined;
  await inSqlTransaction(async (tx) => {
    await q.insertProfileIfMissing(tx, userId, defaultDisplayName(account.displayName));
    await q.updateProfile(tx, userId, { displayName, isDigestOn });
  });
}

async function ensureProfile(tx: Sql, userId: number, accountName: string | null): Promise<void> {
  await q.insertProfileIfMissing(tx, userId, defaultDisplayName(accountName));
}

// --- groups ------------------------------------------------------------------

async function assertRoomForAnotherGroup(tx: Sql, userId: number): Promise<void> {
  await lockKey(tx, `group-memberships:${userId}`);
  if ((await q.countMemberships(tx, userId)) >= GROUPS_PER_CANDIDATE) {
    throw errors.conflict(
      `You can be in up to ${GROUPS_PER_CANDIDATE} groups. Leave one to join another.`,
    );
  }
}

export async function createGroup(
  userId: number,
  input: unknown,
  options: Clock = {},
): Promise<{ groupId: number }> {
  const account = await assertCandidate(userId);
  return start(userId, account.displayName, parseGroupInput(input), options);
}

/** A search party: a group for two to five friends. It has a name and one link, nothing else to set. */
export async function createParty(
  userId: number,
  input: { name?: unknown },
  options: Clock = {},
): Promise<{ groupId: number }> {
  const account = await assertCandidate(userId);
  const group = parseGroupInput({ name: input?.name, joinMode: 'invite' });
  return start(userId, account.displayName, { ...group, isParty: true }, options);
}

async function start(
  userId: number,
  accountName: string | null,
  group: q.GroupInput,
  options: Clock,
): Promise<{ groupId: number }> {
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    await assertRoomForAnotherGroup(tx, userId);
    const recent = await q.countGroupsCreatedSince(tx, userId, new Date(now.getTime() - DAY_MS));
    if (recent >= GROUPS_CREATED_PER_DAY) {
      throw errors.rateLimited(
        `You can create ${GROUPS_CREATED_PER_DAY} groups a day. Try again tomorrow.`,
      );
    }
    await ensureProfile(tx, userId, accountName);
    const groupId = await q.insertGroup(tx, userId, group, now);
    await q.upsertMember(tx, groupId, userId, 'owner', now);
    return { groupId };
  });
}

export async function updateGroup(userId: number, groupId: number, input: unknown): Promise<void> {
  await assertCandidate(userId);
  const group = parseGroupInput(input);
  await inSqlTransaction(async (tx) => {
    assertRole(await requireMembership(tx, userId, groupId), 'owner');
    await q.updateGroupRow(tx, groupId, group);
  });
}

export interface GroupView {
  groupId: number;
  name: string;
  description: string;
  topics: GroupTopic[];
  joinMode: JoinMode;
  isParty: boolean;
  memberCount: number;
  lastActivityAt: Date;
  isMember: boolean;
  role: MemberRole | null;
}

/**
 * A group as the caller may see it. A member sees it. A non-member sees an open group's
 * name, description and size (so they can decide to join) and nothing of an invite-only
 * one. Someone removed from a group sees nothing of it.
 */
export async function getGroup(userId: number, groupId: number): Promise<GroupView | null> {
  await assertCandidate(userId);
  return inSqlTransaction(async (tx) => {
    const group = await q.loadGroup(groupId, tx);
    if (!group) return null;
    const membership = await q.loadMembership(tx, userId, groupId);
    if (membership?.isActive) return { ...group, isMember: true, role: membership.role };
    if (membership?.wasRemoved || group.joinMode !== 'open') return null;
    return { ...group, isMember: false, role: null };
  });
}

export async function listMyGroups(userId: number): Promise<q.MyGroupRow[]> {
  await assertCandidate(userId);
  return q.loadMyGroups(userId);
}

export interface OpenGroupList {
  items: (q.GroupRow & { isMember: boolean })[];
  page: number;
  hasMore: boolean;
}

/** Open groups any candidate can join, most recently active first. */
export async function listOpenGroups(
  userId: number,
  filter: { topic?: unknown; page?: unknown; words?: unknown },
): Promise<OpenGroupList> {
  await assertCandidate(userId);
  const topic = (GROUP_TOPICS as readonly unknown[]).includes(filter?.topic)
    ? (filter.topic as GroupTopic)
    : null;
  const page =
    Number.isInteger(filter?.page) && (filter.page as number) > 0 && (filter.page as number) <= 500
      ? (filter.page as number)
      : 1;
  const words = cleanLine(filter?.words, GROUP_NAME_MAX) ?? '';
  const rows = await q.loadOpenGroups(
    userId,
    { topic, words },
    OPEN_GROUPS_PAGE_SIZE + 1,
    (page - 1) * OPEN_GROUPS_PAGE_SIZE,
  );
  return {
    items: rows.slice(0, OPEN_GROUPS_PAGE_SIZE),
    page,
    hasMore: rows.length > OPEN_GROUPS_PAGE_SIZE,
  };
}

/** Open groups in all, and on each topic that has any, the most first. */
export async function countOpenGroups(
  userId: number,
): Promise<{ total: number; topics: { topic: GroupTopic; count: number }[] }> {
  await assertCandidate(userId);
  const rows = await q.countOpenGroups();
  return {
    total: rows.find((row) => row.topic === null)?.count ?? 0,
    topics: GROUP_TOPICS.flatMap((topic) => {
      const count = rows.find((row) => row.topic === topic)?.count ?? 0;
      return count > 0 ? [{ topic, count }] : [];
    }).toSorted((a, b) => b.count - a.count),
  };
}

// --- joining and leaving -------------------------------------------------------

/** Add the caller to a live group. Someone who was removed cannot come back. */
async function join(
  tx: Sql,
  userId: number,
  accountName: string | null,
  groupId: number,
  now: Date,
): Promise<void> {
  await lockKey(tx, `group:${groupId}`);
  const membership = await q.loadMembership(tx, userId, groupId);
  if (membership?.isActive) return;
  if (membership?.wasRemoved) throw errors.notFound(GROUP_NOT_FOUND);
  await assertRoomForAnotherGroup(tx, userId);
  const isParty = (await q.loadGroup(groupId, tx))?.isParty ?? false;
  const most = isParty ? PARTY_MAX_MEMBERS : GROUP_MAX_MEMBERS;
  if ((await q.countMembers(tx, groupId)) >= most) {
    throw errors.conflict(
      isParty
        ? `This friends group is full. It can have ${most} people.`
        : `This group is full. A group can have ${most} members.`,
    );
  }
  await ensureProfile(tx, userId, accountName);
  await q.upsertMember(tx, groupId, userId, 'member', now);
}

export async function joinOpenGroup(
  userId: number,
  groupId: number,
  options: Clock = {},
): Promise<void> {
  const account = await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const group = await q.loadGroup(groupId, tx);
    if (!group || group.joinMode !== 'open') throw errors.notFound(GROUP_NOT_FOUND);
    await join(tx, userId, account.displayName, groupId, options.now ?? new Date());
  });
}

export async function leaveGroup(
  userId: number,
  groupId: number,
  options: Clock = {},
): Promise<{ closed: boolean }> {
  await assertCandidate(userId);
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `group:${groupId}`);
    const membership = await requireMembership(tx, userId, groupId, { lock: true });
    await q.endMembership(tx, membership.memberId, { left: now });
    if (membership.role !== 'owner') return { closed: false };
    return { closed: (await handOver(tx, groupId, now)) === 'closed' };
  });
}

/**
 * Groups that lost their owner some other way (an account closed, say) get one, or are
 * closed when they have no members. Run by the worker; safe to run again.
 */
export async function repairOwnerlessGroups(
  options: Clock = {},
): Promise<{ promoted: number; closed: number }> {
  const now = options.now ?? new Date();
  const result = { promoted: 0, closed: 0 };
  for (const groupId of await q.loadOwnerlessGroups(200)) {
    const outcome = await inSqlTransaction(async (tx) => {
      await lockKey(tx, `group:${groupId}`);
      // Another run, or the group's own people, may have settled it since the list was read.
      if (!(await q.isOwnerless(tx, groupId))) return null;
      await q.clearClosedOwners(tx, groupId);
      return handOver(tx, groupId, now);
    });
    if (outcome) result[outcome] += 1;
  }
  return result;
}

// --- invite links --------------------------------------------------------------

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** Only the SHA-256 of a token is stored, so the database cannot be used to join a group. */
function tokenHash(token: unknown): string | null {
  if (typeof token !== 'string' || !TOKEN_SHAPE.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}

export interface NewInvite {
  inviteId: number;
  /** Shown once. Rolish keeps only its hash, so it cannot be shown again. */
  token: string;
  expiresAt: Date | null;
}

export async function createInvite(
  userId: number,
  groupId: number,
  input: { expiresInDays?: unknown },
  options: Clock = {},
): Promise<NewInvite> {
  await assertCandidate(userId);
  const days = input?.expiresInDays ?? null;
  if (days !== null && !(INVITE_EXPIRY_DAYS as readonly unknown[]).includes(days)) {
    throw errors.validation(
      `An invite link can last ${INVITE_EXPIRY_DAYS.join(', ')} days, or have no end date.`,
    );
  }
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    assertRole(await requireMembership(tx, userId, groupId), 'moderator');
    await lockKey(tx, `group-invites:${groupId}`);
    const isParty = (await q.loadGroup(groupId, tx))?.isParty ?? false;
    const lasts = isParty ? PARTY_INVITE_DAYS : (days as number | null);
    const expiresAt = lasts === null ? null : new Date(now.getTime() + lasts * DAY_MS);
    // A search party has one link: a new one turns off the one before.
    if (isParty) await q.revokeAllInvites(tx, groupId, now);
    if ((await q.countLiveInvites(tx, groupId, now)) >= INVITES_LIVE_PER_GROUP) {
      throw errors.conflict(
        `A group can have ${INVITES_LIVE_PER_GROUP} working invite links. Turn one off first.`,
      );
    }
    // 256 random bits. Nothing about the group or any person is in the link.
    const token = randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
    const inviteId = await q.insertInvite(
      tx,
      groupId,
      userId,
      tokenHash(token) as string,
      expiresAt,
      now,
    );
    return { inviteId, token, expiresAt };
  });
}

export interface InviteView extends q.InviteRow {
  isLive: boolean;
}

export async function listInvites(
  userId: number,
  groupId: number,
  options: Clock = {},
): Promise<InviteView[]> {
  await assertCandidate(userId);
  const now = options.now ?? new Date();
  await inSqlTransaction(async (tx) =>
    assertRole(await requireMembership(tx, userId, groupId), 'moderator'),
  );
  return (await q.loadInvites(groupId)).map((invite) => ({
    ...invite,
    isLive: !invite.revokedAt && (!invite.expiresAt || invite.expiresAt > now),
  }));
}

export async function revokeInvite(
  userId: number,
  groupId: number,
  inviteId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    // The lock a joining person holds: after this returns, the link admits nobody.
    await lockKey(tx, `group:${groupId}`);
    assertRole(await requireMembership(tx, userId, groupId), 'moderator');
    const changed = await q.revokeInviteRow(tx, groupId, inviteId, options.now ?? new Date());
    if (changed === 0) throw errors.notFound('That invite link was not found.');
  });
}

export interface InvitePreview {
  groupId: number;
  name: string;
  description: string;
  topics: GroupTopic[];
  isParty: boolean;
  memberCount: number;
  isMember: boolean;
}

/** What a working invite link leads to, for a candidate deciding whether to join. Null for any other link. */
export async function previewInvite(
  userId: number,
  token: string,
  options: Clock = {},
): Promise<InvitePreview | null> {
  await assertCandidate(userId);
  const hash = tokenHash(token);
  if (!hash) return null;
  return inSqlTransaction(async (tx) => {
    const groupId = await q.loadGroupIdByInvite(hash, options.now ?? new Date(), tx);
    const group = groupId === null ? null : await q.loadGroup(groupId, tx);
    if (!group) return null;
    const membership = await q.loadMembership(tx, userId, group.groupId);
    if (membership?.wasRemoved) return null;
    return {
      groupId: group.groupId,
      name: group.name,
      description: group.description,
      topics: group.topics,
      isParty: group.isParty,
      memberCount: group.memberCount,
      isMember: membership?.isActive ?? false,
    };
  });
}

const INVITE_NOT_FOUND =
  'This invite link does not work. Ask the person who sent it for a new one.';

export async function joinWithInvite(
  userId: number,
  token: string,
  options: Clock = {},
): Promise<{ groupId: number }> {
  const account = await assertCandidate(userId);
  const hash = tokenHash(token);
  if (!hash) throw errors.notFound(INVITE_NOT_FOUND);
  const now = options.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    const groupId = await q.loadGroupIdByInvite(hash, now, tx);
    if (groupId === null) throw errors.notFound(INVITE_NOT_FOUND);
    // Asked again under the group's lock: the link may have been turned off meanwhile.
    await lockKey(tx, `group:${groupId}`);
    if ((await q.loadGroupIdByInvite(hash, now, tx)) !== groupId) {
      throw errors.notFound(INVITE_NOT_FOUND);
    }
    await join(tx, userId, account.displayName, groupId, now);
    return { groupId };
  });
}

// --- members -------------------------------------------------------------------

/** A group's members for one of them: display name, role and join date. Nothing else. */
export async function listMembers(userId: number, groupId: number): Promise<q.MemberListRow[]> {
  await assertCandidate(userId);
  await inSqlTransaction((tx) => requireMembership(tx, userId, groupId));
  return q.loadMembers(groupId, userId);
}

const MEMBER_NOT_FOUND = 'That member was not found in this group.';

/** The caller's membership and another current member of the same group, both locked. */
async function callerAndTarget(tx: Sql, userId: number, groupId: number, memberId: number) {
  await lockKey(tx, `group:${groupId}`);
  const caller = await requireMembership(tx, userId, groupId, { lock: true });
  return {
    caller,
    target: async () => {
      const target = await q.loadMemberById(tx, groupId, memberId);
      if (!target) throw errors.notFound(MEMBER_NOT_FOUND);
      return target;
    },
  };
}

export async function setMemberRole(
  userId: number,
  groupId: number,
  memberId: number,
  role: 'moderator' | 'member',
): Promise<void> {
  await assertCandidate(userId);
  if (role !== 'moderator' && role !== 'member') {
    throw errors.validation('Choose moderator or member.');
  }
  await inSqlTransaction(async (tx) => {
    const { caller, target } = await callerAndTarget(tx, userId, groupId, memberId);
    assertRole(caller, 'owner');
    const member = await target();
    if (member.memberId === caller.memberId) {
      throw errors.validation('To stop being the owner, hand the group to another member.');
    }
    await q.setRole(tx, member.memberId, role);
  });
}

export async function transferOwnership(
  userId: number,
  groupId: number,
  memberId: number,
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const { caller, target } = await callerAndTarget(tx, userId, groupId, memberId);
    assertRole(caller, 'owner');
    const member = await target();
    if (member.memberId === caller.memberId) throw errors.validation('You already own this group.');
    await assertCandidate(member.userId, tx);
    await q.setRole(tx, caller.memberId, 'moderator');
    await q.setRole(tx, member.memberId, 'owner');
  });
}

/** Remove a member. A moderator can remove members; only the owner can remove a moderator. */
export async function removeMember(
  userId: number,
  groupId: number,
  memberId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const { caller, target } = await callerAndTarget(tx, userId, groupId, memberId);
    assertRole(caller, 'moderator');
    const member = await target();
    if (member.memberId === caller.memberId) {
      throw errors.validation('To leave the group, use Leave group.');
    }
    if (member.role === 'owner' || (member.role === 'moderator' && caller.role !== 'owner')) {
      throw errors.forbidden('Only the group’s owner can remove a moderator.');
    }
    await q.endMembership(tx, member.memberId, {
      removed: options.now ?? new Date(),
      byUserId: userId,
    });
  });
}

async function block(userId: number, groupId: number, memberId: number, isBlocked: boolean) {
  await assertCandidate(userId);
  const blockedUserId = await inSqlTransaction(async (tx) => {
    const caller = await requireMembership(tx, userId, groupId);
    // Someone who has left can still be blocked: what they wrote is still there.
    const target = await q.loadMemberById(tx, groupId, memberId, true);
    if (!target) throw errors.notFound(MEMBER_NOT_FOUND);
    if (target.memberId === caller.memberId) throw errors.validation('You cannot block yourself.');
    return target.userId;
  });
  await q.setBlock(userId, blockedUserId, isBlocked);
}

/** Hide a member's posts and comments from the caller, in every group. Only the caller sees the difference. */
export async function blockMember(
  userId: number,
  groupId: number,
  memberId: number,
): Promise<void> {
  await block(userId, groupId, memberId, true);
}

export async function unblockMember(
  userId: number,
  groupId: number,
  memberId: number,
): Promise<void> {
  await block(userId, groupId, memberId, false);
}
