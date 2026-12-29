import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { GroupTopic, JoinMode, MemberRole } from './constants';

/**
 * Database access for groups, members, invite links and blocks. Posts and comments are
 * in `post-queries.ts`; reports and takedowns in `safety-queries.ts`; what only a search
 * party has in `party-queries.ts`. Only these four files name the group tables.
 *
 * "A live group" is one that is not closed and not taken down. "A member" is a
 * membership that has not ended (not left, not removed).
 */

export const LIVE_GROUP = 'g.deleted_at IS NULL AND g.taken_down_at IS NULL';
export const ACTIVE_MEMBER = 'm.left_at IS NULL AND m.removed_at IS NULL';

export async function loadAccount(
  userId: number,
  tx: Sql = sqlPool(),
): Promise<{ kind: string; displayName: string | null } | null> {
  return first(
    await tx.query<{ kind: string; displayName: string | null }>(
      'SELECT kind, display_name AS "displayName" FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId],
    ),
  );
}

// --- profiles ----------------------------------------------------------------

export interface ProfileRow {
  displayName: string;
  isDigestOn: boolean;
}

export async function loadProfile(userId: number, tx: Sql = sqlPool()): Promise<ProfileRow | null> {
  return first(
    await tx.query<ProfileRow>(
      'SELECT display_name AS "displayName", is_digest_on AS "isDigestOn" FROM group_profiles WHERE user_id = $1',
      [userId],
    ),
  );
}

/** Create the caller's group profile if they have none. An existing one is left alone. */
export async function insertProfileIfMissing(
  tx: Sql,
  userId: number,
  displayName: string,
): Promise<void> {
  await tx.query(
    `INSERT INTO group_profiles (user_id, display_name) VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, displayName],
  );
}

export async function updateProfile(
  tx: Sql,
  userId: number,
  change: { displayName?: string; isDigestOn?: boolean },
): Promise<void> {
  await tx.query(
    `UPDATE group_profiles
     SET display_name = COALESCE($2, display_name), is_digest_on = COALESCE($3, is_digest_on),
         updated_at = now()
     WHERE user_id = $1`,
    [userId, change.displayName ?? null, change.isDigestOn ?? null],
  );
}

// --- groups ------------------------------------------------------------------

export interface GroupInput {
  isParty?: boolean;
  name: string;
  description: string;
  topics: GroupTopic[];
  joinMode: JoinMode;
}

export async function countGroupsCreatedSince(
  tx: Sql,
  userId: number,
  since: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM groups WHERE created_by_user_id = $1 AND created_at > $2',
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

export async function insertGroup(
  tx: Sql,
  userId: number,
  input: GroupInput,
  now: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO groups (name, description, topics, join_mode, created_by_user_id, last_activity_at, created_at, is_party)
       VALUES ($1, $2, $3::varchar[], $4, $5, $6, $6, $7) RETURNING id`,
      [
        input.name,
        input.description,
        input.topics,
        input.joinMode,
        userId,
        now,
        input.isParty ?? false,
      ],
    ),
  );
  return (row as { id: number }).id;
}

/** A search party stays invite-only, whatever is asked. */
export async function updateGroupRow(tx: Sql, groupId: number, input: GroupInput): Promise<void> {
  await tx.query(
    `UPDATE groups SET name = $2, description = $3, topics = $4::varchar[],
       join_mode = CASE WHEN is_party THEN 'invite' ELSE $5 END, updated_at = now()
     WHERE id = $1`,
    [groupId, input.name, input.description, input.topics, input.joinMode],
  );
}

/** Close a group. Its content and reports are seen to by `handOver`, which is the only caller. */
export async function closeGroup(tx: Sql, groupId: number, now: Date): Promise<void> {
  await tx.query('UPDATE groups SET deleted_at = $2, updated_at = now() WHERE id = $1', [
    groupId,
    now,
  ]);
  await tx.query(
    'UPDATE group_invites SET revoked_at = $2, updated_at = now() WHERE group_id = $1 AND revoked_at IS NULL',
    [groupId, now],
  );
}

export interface GroupRow {
  groupId: number;
  name: string;
  description: string;
  topics: GroupTopic[];
  joinMode: JoinMode;
  memberCount: number;
  lastActivityAt: Date;
  /** A search party: two to five friends, never open. */
  isParty: boolean;
}

const GROUP_COLUMNS = `g.id AS "groupId", g.name, g.description, g.topics, g.join_mode AS "joinMode",
  g.last_activity_at AS "lastActivityAt", g.is_party AS "isParty",
  (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id AND ${ACTIVE_MEMBER}) AS "memberCount"`;

/** A live group by id, whoever asks. The caller decides what a non-member may see of it. */
export async function loadGroup(groupId: number, tx: Sql = sqlPool()): Promise<GroupRow | null> {
  return first(
    await tx.query<GroupRow>(
      `SELECT ${GROUP_COLUMNS} FROM groups g WHERE g.id = $1 AND ${LIVE_GROUP}`,
      [groupId],
    ),
  );
}

export interface MyGroupRow extends GroupRow {
  role: MemberRole;
  hasUnread: boolean;
}

/** The live groups one person is a member of, most recently active first. */
export async function loadMyGroups(userId: number): Promise<MyGroupRow[]> {
  const { rows } = await sqlPool().query<MyGroupRow>(
    `SELECT ${GROUP_COLUMNS}, me.role, (g.last_activity_at > me.last_read_at OR EXISTS (
              SELECT 1 FROM group_page_reads r WHERE r.group_id = g.id
                AND r.owner_user_id <> me.user_id AND r.created_at > me.last_read_at)) AS "hasUnread"
     FROM group_members me
     JOIN groups g ON g.id = me.group_id AND ${LIVE_GROUP}
     WHERE me.user_id = $1 AND me.left_at IS NULL AND me.removed_at IS NULL
     ORDER BY g.last_activity_at DESC, g.id DESC
     LIMIT 100`,
    [userId],
  );
  return rows;
}

/** Open, live groups, most recently active first. One more than `limit` is asked for, to know if there are more. */
export async function loadOpenGroups(
  userId: number,
  { topic, words }: { topic: GroupTopic | null; words: string },
  limit: number,
  offset: number,
): Promise<(GroupRow & { isMember: boolean })[]> {
  const { rows } = await sqlPool().query<GroupRow & { isMember: boolean }>(
    `SELECT ${GROUP_COLUMNS},
            EXISTS (SELECT 1 FROM group_members m
                    WHERE m.group_id = g.id AND m.user_id = $1 AND ${ACTIVE_MEMBER}) AS "isMember"
     FROM groups g
     WHERE g.join_mode = 'open' AND ${LIVE_GROUP} AND ($2::varchar IS NULL OR $2 = ANY(g.topics))
       AND ($5 = '' OR position(lower($5) IN lower(g.name || ' ' || g.description)) > 0)
     ORDER BY g.last_activity_at DESC, g.id
     LIMIT $3 OFFSET $4`,
    [userId, topic, limit, offset, words],
  );
  return rows;
}

/** How many open groups there are, and on each topic. A group may be on several. */
export async function countOpenGroups(): Promise<{ topic: GroupTopic | null; count: number }[]> {
  const { rows } = await sqlPool().query<{ topic: GroupTopic | null; count: number }>(
    `SELECT NULL AS topic, count(*)::int AS count FROM groups g
     WHERE g.join_mode = 'open' AND ${LIVE_GROUP}
     UNION ALL
     SELECT t.topic, count(*)::int FROM groups g, unnest(g.topics) AS t(topic)
     WHERE g.join_mode = 'open' AND ${LIVE_GROUP}
     GROUP BY t.topic`,
  );
  return rows;
}

// --- members -----------------------------------------------------------------

export interface MembershipRow {
  memberId: number;
  groupId: number;
  userId: number;
  role: MemberRole;
  isActive: boolean;
  wasRemoved: boolean;
}

const MEMBER_COLUMNS = `m.id AS "memberId", m.group_id AS "groupId", m.user_id AS "userId", m.role,
  (${ACTIVE_MEMBER}) AS "isActive", (m.removed_at IS NOT NULL) AS "wasRemoved"`;

/** One person's membership row in a live group, whether or not it has ended. */
export async function loadMembership(
  tx: Sql,
  userId: number,
  groupId: number,
  lock = false,
): Promise<MembershipRow | null> {
  return first(
    await tx.query<MembershipRow>(
      `SELECT ${MEMBER_COLUMNS}
       FROM group_members m JOIN groups g ON g.id = m.group_id AND ${LIVE_GROUP}
       WHERE m.user_id = $1 AND m.group_id = $2 ${lock ? 'FOR UPDATE OF m' : ''}`,
      [userId, groupId],
    ),
  );
}

/**
 * A current member of this group by their membership id. Never one from another group.
 * `evenIfGone` also finds someone who has left or was removed.
 */
export async function loadMemberById(
  tx: Sql,
  groupId: number,
  memberId: number,
  evenIfGone = false,
): Promise<MembershipRow | null> {
  return first(
    await tx.query<MembershipRow>(
      `SELECT ${MEMBER_COLUMNS} FROM group_members m
       WHERE m.group_id = $1 AND m.id = $2 ${evenIfGone ? '' : `AND ${ACTIVE_MEMBER}`} FOR UPDATE`,
      [groupId, memberId],
    ),
  );
}

export async function countMembers(tx: Sql, groupId: number): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM group_members m WHERE m.group_id = $1 AND ${ACTIVE_MEMBER}`,
      [groupId],
    ),
  );
  return row?.n ?? 0;
}

export async function countMemberships(tx: Sql, userId: number): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n
       FROM group_members m JOIN groups g ON g.id = m.group_id AND ${LIVE_GROUP}
       WHERE m.user_id = $1 AND ${ACTIVE_MEMBER}`,
      [userId],
    ),
  );
  return row?.n ?? 0;
}

/** Add a member, or bring back one who left. The read mark starts now. */
export async function upsertMember(
  tx: Sql,
  groupId: number,
  userId: number,
  role: MemberRole,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO group_members (group_id, user_id, role, joined_at, last_read_at)
     VALUES ($1, $2, $3, $4, $4)
     ON CONFLICT (group_id, user_id) DO UPDATE
       SET role = EXCLUDED.role, joined_at = EXCLUDED.joined_at, last_read_at = EXCLUDED.last_read_at,
           left_at = NULL, updated_at = now()
       WHERE group_members.removed_at IS NULL`,
    [groupId, userId, role, now],
  );
}

/** The links a person made stop working when they may no longer make any. */
async function revokeInvitesMadeBy(tx: Sql, memberId: number): Promise<void> {
  await tx.query(
    `UPDATE group_invites i SET revoked_at = now(), updated_at = now()
     FROM group_members m
     WHERE m.id = $1 AND i.group_id = m.group_id AND i.created_by_user_id = m.user_id
       AND i.revoked_at IS NULL`,
    [memberId],
  );
}

export async function setRole(tx: Sql, memberId: number, role: MemberRole): Promise<void> {
  await tx.query('UPDATE group_members SET role = $2, updated_at = now() WHERE id = $1', [
    memberId,
    role,
  ]);
  if (role === 'member') await revokeInvitesMadeBy(tx, memberId);
}

export async function endMembership(
  tx: Sql,
  memberId: number,
  /** `byUserId` is null when Rolish's staff removed them. */
  how: { left: Date } | { removed: Date; byUserId: number | null },
): Promise<void> {
  if ('left' in how) {
    await tx.query(
      `UPDATE group_members SET left_at = $2, role = 'member', updated_at = now() WHERE id = $1`,
      [memberId, how.left],
    );
  } else {
    await tx.query(
      `UPDATE group_members SET removed_at = $2, removed_by_user_id = $3, role = 'member', updated_at = now()
       WHERE id = $1`,
      [memberId, how.removed, how.byUserId],
    );
  }
  await revokeInvitesMadeBy(tx, memberId);
  // What a search party saw of them goes at once: their count, and the pages they shared.
  await tx.query('UPDATE group_members SET is_count_shown = false WHERE id = $1', [memberId]);
  await tx.query(
    `DELETE FROM group_page_reads r USING group_members m
     WHERE m.id = $1 AND r.group_id = m.group_id AND r.owner_user_id = m.user_id`,
    [memberId],
  );
}

/** Who takes over a group with no owner: the longest-standing moderator, else the longest-standing member. */
export async function loadSuccessor(tx: Sql, groupId: number): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      `SELECT m.id FROM group_members m
       JOIN users u ON u.id = m.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
       WHERE m.group_id = $1 AND ${ACTIVE_MEMBER} AND m.role <> 'owner'
       ORDER BY (m.role = 'moderator') DESC, m.joined_at, m.id
       LIMIT 1 FOR UPDATE OF m`,
      [groupId],
    ),
  );
  return row?.id ?? null;
}

const HAS_OWNER = `EXISTS (SELECT 1 FROM group_members m
  JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
  WHERE m.group_id = g.id AND ${ACTIVE_MEMBER} AND m.role = 'owner')`;

/** Live groups that have no owner among their current members. An owner whose account is closed is none. */
export async function loadOwnerlessGroups(limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT g.id FROM groups g WHERE g.deleted_at IS NULL AND NOT ${HAS_OWNER}
     ORDER BY g.id LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.id);
}

/** The same question about one group, asked again once its lock is held. */
export async function isOwnerless(tx: Sql, groupId: number): Promise<boolean> {
  return (
    first(
      await tx.query(
        `SELECT g.id FROM groups g WHERE g.id = $1 AND g.deleted_at IS NULL AND NOT ${HAS_OWNER}`,
        [groupId],
      ),
    ) !== null
  );
}

/** An owner whose account is closed stops being one, so a group never has two. */
export async function clearClosedOwners(tx: Sql, groupId: number): Promise<void> {
  await tx.query(
    `UPDATE group_members m SET role = 'member', updated_at = now()
     FROM users u
     WHERE m.group_id = $1 AND m.role = 'owner' AND u.id = m.user_id AND u.deleted_at IS NOT NULL`,
    [groupId],
  );
}

export interface MemberListRow {
  memberId: number;
  displayName: string;
  role: MemberRole;
  joinedAt: Date;
  isYou: boolean;
  isBlockedByYou: boolean;
}

/** A group's current members for one of them: display name, role and join date. Nothing else. */
export async function loadMembers(groupId: number, viewerUserId: number): Promise<MemberListRow[]> {
  const { rows } = await sqlPool().query<MemberListRow>(
    `SELECT m.id AS "memberId", COALESCE(p.display_name, 'Candidate') AS "displayName", m.role,
            m.joined_at AS "joinedAt", (m.user_id = $2) AS "isYou",
            EXISTS (SELECT 1 FROM group_blocks b
                    WHERE b.blocker_user_id = $2 AND b.blocked_user_id = m.user_id
                      AND b.deleted_at IS NULL) AS "isBlockedByYou"
     FROM group_members m
     LEFT JOIN group_profiles p ON p.user_id = m.user_id
     WHERE m.group_id = $1 AND ${ACTIVE_MEMBER}
     ORDER BY m.joined_at, m.id
     LIMIT 1000`,
    [groupId, viewerUserId],
  );
  return rows;
}

export async function touchRead(userId: number, groupId: number, at: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE group_members SET last_read_at = $3, updated_at = now()
     WHERE user_id = $1 AND group_id = $2 AND left_at IS NULL AND removed_at IS NULL`,
    [userId, groupId, at],
  );
}

// --- invites -----------------------------------------------------------------

export interface InviteRow {
  inviteId: number;
  createdAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

export async function countLiveInvites(tx: Sql, groupId: number, now: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM group_invites
       WHERE group_id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > $2)`,
      [groupId, now],
    ),
  );
  return row?.n ?? 0;
}

export async function insertInvite(
  tx: Sql,
  groupId: number,
  userId: number,
  tokenHash: string,
  expiresAt: Date | null,
  now: Date,
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO group_invites (group_id, token_hash, created_by_user_id, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [groupId, tokenHash, userId, expiresAt, now],
    ),
  );
  return (row as { id: number }).id;
}

export async function loadInvites(groupId: number): Promise<InviteRow[]> {
  const { rows } = await sqlPool().query<InviteRow>(
    `SELECT id AS "inviteId", created_at AS "createdAt", expires_at AS "expiresAt", revoked_at AS "revokedAt"
     FROM group_invites WHERE group_id = $1 ORDER BY id DESC LIMIT 50`,
    [groupId],
  );
  return rows;
}

export async function revokeAllInvites(tx: Sql, groupId: number, now: Date): Promise<void> {
  await tx.query(
    'UPDATE group_invites SET revoked_at = $2, updated_at = now() WHERE group_id = $1 AND revoked_at IS NULL',
    [groupId, now],
  );
}

export async function revokeInviteRow(
  tx: Sql,
  groupId: number,
  inviteId: number,
  now: Date,
): Promise<number> {
  const result = await tx.query(
    `UPDATE group_invites SET revoked_at = COALESCE(revoked_at, $3), updated_at = now()
     WHERE group_id = $1 AND id = $2`,
    [groupId, inviteId, now],
  );
  return result.rowCount ?? 0;
}

/** The live group a working invite link leads to, by the hash of its token. */
export async function loadGroupIdByInvite(
  tokenHash: string,
  now: Date,
  tx: Sql = sqlPool(),
): Promise<number | null> {
  const row = first(
    await tx.query<{ groupId: number }>(
      `SELECT i.group_id AS "groupId"
       FROM group_invites i JOIN groups g ON g.id = i.group_id AND ${LIVE_GROUP}
       WHERE i.token_hash = $1 AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > $2)`,
      [tokenHash, now],
    ),
  );
  return row?.groupId ?? null;
}

// --- blocks ------------------------------------------------------------------

export async function setBlock(
  blockerUserId: number,
  blockedUserId: number,
  isBlocked: boolean,
): Promise<void> {
  if (isBlocked) {
    await sqlPool().query(
      `INSERT INTO group_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2)
       ON CONFLICT (blocker_user_id, blocked_user_id)
       DO UPDATE SET deleted_at = NULL, updated_at = now()`,
      [blockerUserId, blockedUserId],
    );
  } else {
    await sqlPool().query(
      `UPDATE group_blocks SET deleted_at = now(), updated_at = now()
       WHERE blocker_user_id = $1 AND blocked_user_id = $2 AND deleted_at IS NULL`,
      [blockerUserId, blockedUserId],
    );
  }
}

// --- the activity email ----------------------------------------------------------

/**
 * Candidates who should get "new activity in your groups": the email is on, the last one
 * was sent before `notAfter` (or never), and a live group they are in has had activity
 * that they have not read and that is newer than the last email.
 */
export async function loadDigestDue(
  notAfter: Date,
  limit: number,
): Promise<{ userId: number; email: string }[]> {
  const { rows } = await sqlPool().query<{ userId: number; email: string }>(
    `SELECT p.user_id AS "userId", u.email
     FROM group_profiles p
     JOIN users u ON u.id = p.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
     WHERE p.is_digest_on AND (p.last_digest_at IS NULL OR p.last_digest_at <= $1)
       AND EXISTS (
         SELECT 1 FROM group_members m
         JOIN groups g ON g.id = m.group_id AND ${LIVE_GROUP}
         WHERE m.user_id = p.user_id AND ${ACTIVE_MEMBER}
           AND g.last_activity_at > m.last_read_at
           AND (p.last_digest_at IS NULL OR g.last_activity_at > p.last_digest_at))
     ORDER BY p.user_id
     LIMIT $2`,
    [notAfter, limit],
  );
  return rows;
}

/** Claim one person's email for now. False when another run got there first. */
export async function claimDigest(userId: number, notAfter: Date, now: Date): Promise<boolean> {
  const result = await sqlPool().query(
    `UPDATE group_profiles SET last_digest_at = $3, updated_at = now()
     WHERE user_id = $1 AND (last_digest_at IS NULL OR last_digest_at <= $2)`,
    [userId, notAfter, now],
  );
  return (result.rowCount ?? 0) > 0;
}
