import { and, eq, isNull } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { first, inSqlTransaction, sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { listClosedAddresses } from '@/modules/account-deletion';
import { looksAutomated } from '@/modules/outreach/page';
import { arePlansOn, getAllowance, giveGift } from '@/modules/plans';
import { GIFT_PITCHES, REWARDED_FRIENDS_A_YEAR } from './limits';
import {
  firstNameOf,
  inboxOf,
  isCode,
  isSomebodyNew,
  newCode,
  VISITS_COUNTED_A_DAY,
  yearStart,
} from './rules';
import { friendLinks } from './schema';

/**
 * A friend brings a friend. The link is the person's own and they send it themself: Rolish writes
 * to nobody. Each side learns only what the other was told it would: first names, that the friend
 * joined, and that they sent a first pitch.
 */

export const invitePath = (code: string) => `/i/${code}`;

const NAME = (user: string) => `coalesce(
  (SELECT p.full_name FROM candidate_profiles p WHERE p.user_id = ${user}.id AND p.deleted_at IS NULL),
  ${user}.display_name)`;

/** The person's one link, made the first time it is asked for. */
export async function getOwnInviteCode(userId: number): Promise<string> {
  const { rows } = await sqlPool().query<{ code: string }>(
    `INSERT INTO friend_links (user_id, code) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING code`,
    [userId, newCode()],
  );
  return (rows[0] as { code: string }).code;
}

/**
 * What an invite gives, as it is today. Said on every screen from here, so that none of them
 * promises pitches to somebody who would get none.
 */
export interface GiftTerms {
  /** Null: pitches have no limit for anybody now, so there is nothing to give. */
  pitches: number | null;
}
export const giftTerms = (now: Date = new Date()): GiftTerms => ({
  pitches: arePlansOn(now) ? GIFT_PITCHES : null,
});

export interface Invite {
  inviterId: number;
  inviterName: string | null;
}

/** Whose link it is, by first name. Null for any code that leads to nobody. */
export async function readInvite(code: unknown): Promise<Invite | null> {
  if (!isCode(code)) return null;
  const row = first(
    await sqlPool().query<{ inviterId: number; name: string | null }>(
      `SELECT u.id AS "inviterId", ${NAME('u')} AS name FROM friend_links l
       JOIN users u ON u.id = l.user_id AND u.deleted_at IS NULL WHERE l.code = $1`,
      [code],
    ),
  );
  return row && { inviterId: row.inviterId, inviterName: firstNameOf(row.name) };
}

/** The page was opened: a time and nothing else, once a minute, without link previews. */
export async function countInviteVisit(
  code: string,
  { userAgent, now = new Date() }: { userAgent: string | null; now?: Date },
): Promise<boolean> {
  if (!isCode(code) || looksAutomated(userAgent)) return false;
  const { rowCount } = await sqlPool().query(
    `INSERT INTO friend_link_visits (link_id, visited_at)
     SELECT l.id, $2 FROM friend_links l WHERE l.code = $1
       AND NOT EXISTS (SELECT 1 FROM friend_link_visits v
         WHERE v.link_id = l.id AND v.visited_at > $2::timestamptz - interval '1 minute')
       AND (SELECT count(*) FROM friend_link_visits v
         WHERE v.link_id = l.id AND v.visited_at > $2::timestamptz - interval '1 day') < $3`,
    [code, now, VISITS_COUNTED_A_DAY],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * A new candidate signed in with an invite in hand. Nothing is noted, and nobody is told, when it
 * is the inviter's own inbox under another spelling, or one that has an account already.
 */
export async function recordFriendJoined(
  friendId: number,
  code: string | undefined,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  const invite = await readInvite(code);
  if (!invite || invite.inviterId === friendId) return false;
  return inSqlTransaction(async (tx) => {
    const people = await tx.query<{ id: number; email: string }>(
      `SELECT id, email FROM users WHERE id = ANY($1) AND kind = 'candidate' AND deleted_at IS NULL`,
      [[friendId, invite.inviterId]],
    );
    const friend = people.rows.find((row) => row.id === friendId);
    const inviter = people.rows.find((row) => row.id === invite.inviterId);
    if (!friend || !inviter) return false;
    const nameOnly = (inboxOf(friend.email).split('@')[0] ?? '').replaceAll('.', '');
    const alike = await tx.query<{ email: string }>(
      `SELECT email FROM users WHERE deleted_at IS NULL AND id <> $1
         AND replace(split_part(split_part(email, '@', 1), '+', 1), '.', '') = $2`,
      [friendId, nameOnly],
    );
    const isNew = isSomebodyNew(friend.email, {
      inviter: inviter.email,
      others: [...alike.rows.map((row) => row.email), ...(await listClosedAddresses(nameOnly))],
    });
    if (!isNew) return false;
    const { rowCount } = await tx.query(
      `INSERT INTO friend_joins (inviter_user_id, friend_user_id, joined_at)
       VALUES ($1, $2, $3) ON CONFLICT (friend_user_id) DO NOTHING`,
      [inviter.id, friendId, now],
    );
    return (rowCount ?? 0) > 0;
  });
}

/**
 * The first pitch of each friend who has not had one yet: an email that Rolish sent, or an
 * application on Rolish. One they only marked as sent does not count, since nobody can see it.
 */
const FIRST_PITCH = `(SELECT min(x.at) FROM (
    SELECT p.sent_at AS at FROM pitches p WHERE p.user_id = j.friend_user_id
    UNION ALL
    SELECT a.created_at FROM applications a
      WHERE a.candidate_user_id = j.friend_user_id AND a.source = 'kaam_apply') x
  WHERE x.at >= j.joined_at)`;

/** The recurring look. Notes each first pitch once and gives both what they were told they get. */
export async function settleFirstPitches({
  now = new Date(),
}: { now?: Date } = {}): Promise<number> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT j.id FROM friend_joins j
     WHERE j.first_pitch_at IS NULL AND j.friend_user_id IS NOT NULL AND ${FIRST_PITCH} IS NOT NULL
     ORDER BY j.id LIMIT 500`,
  );
  let settled = 0;
  for (const { id } of rows) {
    try {
      if (await settleOne(id, now)) settled += 1;
    } catch (error) {
      getLogger().warn('growth.first_pitch_failed', { err: error, joinId: id });
    }
  }
  return settled;
}

async function settleOne(joinId: number, now: Date): Promise<boolean> {
  return inSqlTransaction(async (tx) => {
    const join = first(
      await tx.query<{ inviterId: number | null; friendId: number }>(
        `UPDATE friend_joins j SET first_pitch_at = ${FIRST_PITCH}, updated_at = now()
         WHERE j.id = $1 AND j.first_pitch_at IS NULL AND ${FIRST_PITCH} IS NOT NULL
         RETURNING j.inviter_user_id AS "inviterId", j.friend_user_id AS "friendId"`,
        [joinId],
      ),
    );
    if (!join) return false;
    const gift = {
      feature: 'pitch',
      amount: GIFT_PITCHES,
      reference: `friend:${joinId}`,
      now,
    } as const;
    // Always in the order of the ids, so that two pairs cannot wait on each other.
    const people = [
      { userId: join.friendId, reason: 'was_invited' as const, mostSince: undefined },
      ...(join.inviterId === null
        ? []
        : [
            {
              userId: join.inviterId,
              reason: 'friend_pitched' as const,
              mostSince: { most: REWARDED_FRIENDS_A_YEAR, since: yearStart(now) },
            },
          ]),
    ].sort((a, b) => a.userId - b.userId);
    for (const person of people) await giveGift(tx, { ...gift, ...person });
    return true;
  });
}

export interface InvitedFriend {
  joinId: number;
  /** Null until they have a name on Rolish. */
  name: string | null;
  joinedAt: Date;
  firstPitchAt: Date | null;
  /** Pitches the caller was given for this friend. */
  given: number;
}
export interface InviteOverview {
  code: string;
  terms: GiftTerms;
  /** The caller themself has no monthly limit, though others do: only the friend gets pitches. */
  isUnlimited: boolean;
  opened: number;
  friends: InvitedFriend[];
  /** Given and not used yet. */
  giftsLeft: number;
  /** Friends they were given something for this year, of the most there can be. */
  rewarded: number;
  /** Whose invite they came by themself. */
  cameBy: string | null;
}

const FRIENDS_SHOWN = 100;

export async function getInviteOverview(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<InviteOverview> {
  const code = await getOwnInviteCode(userId);
  const [friends, sums, allowance] = await Promise.all([
    sqlPool().query<InvitedFriend>(
      `SELECT j.id AS "joinId", ${NAME('f')} AS name, j.joined_at AS "joinedAt",
         j.first_pitch_at AS "firstPitchAt",
         coalesce((SELECT sum(g.amount)::int FROM plan_gifts g WHERE g.user_id = $1
           AND g.reason = 'friend_pitched' AND g.reference = 'friend:' || j.id), 0) AS given
       FROM friend_joins j JOIN users f ON f.id = j.friend_user_id AND f.deleted_at IS NULL
       WHERE j.inviter_user_id = $1 ORDER BY j.joined_at DESC, j.id DESC LIMIT ${FRIENDS_SHOWN}`,
      [userId],
    ),
    sqlPool().query<{ opened: number; rewarded: number; cameBy: string | null }>(
      `SELECT (SELECT count(*)::int FROM friend_link_visits v JOIN friend_links l ON l.id = v.link_id
           WHERE l.user_id = $1) AS opened,
         (SELECT count(*)::int FROM plan_gifts g WHERE g.user_id = $1
           AND g.reason = 'friend_pitched' AND g.given_at >= $2) AS rewarded,
         (SELECT ${NAME('i')} FROM friend_joins j JOIN users i ON i.id = j.inviter_user_id
           WHERE j.friend_user_id = $1) AS "cameBy"`,
      [userId, yearStart(now)],
    ),
    getAllowance({ userId }, 'pitch', { now }),
  ]);
  const totals = sums.rows[0];
  const terms = giftTerms(now);
  return {
    code,
    terms,
    isUnlimited: terms.pitches !== null && allowance.left === null,
    opened: totals?.opened ?? 0,
    friends: friends.rows.map((friend) => ({ ...friend, name: firstNameOf(friend.name) })),
    giftsLeft: allowance.gifts.left,
    rewarded: totals?.rewarded ?? 0,
    cameBy: firstNameOf(totals?.cameBy),
  };
}

/** The words we suggest with the link. The person sends them, or their own. */
export function inviteWords(code: string): string {
  return `I am using Rolish for my job search. You pick a job, and it helps you write a short case study of how you would do it, from your own work. Have a look: ${getConfig().appUrl}${invitePath(code)}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const NUDGE_STAYS_MS = 60 * 60 * 1000;

/**
 * The one time somebody is asked whether a friend would like this: on the page of a pitch that
 * went, or was answered, in the last days. It stays for the hour it was first shown in, so that a
 * reload does not take it away, and never comes back.
 */
export async function mayNudge(
  userId: number,
  moment: { sentAt: Date | null; repliedAt: Date | null },
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  const isFresh = [moment.sentAt, moment.repliedAt].some(
    (at) => at !== null && now.getTime() - at.getTime() < 3 * DAY_MS,
  );
  if (!isFresh) return false;
  const [link] = await getDb()
    .select({ shownAt: friendLinks.nudgeShownAt, closedAt: friendLinks.nudgeClosedAt })
    .from(friendLinks)
    .where(eq(friendLinks.userId, userId))
    .limit(1);
  if (!link) return true;
  if (link.closedAt) return false;
  return !link.shownAt || now.getTime() - link.shownAt.getTime() < NUDGE_STAYS_MS;
}

export async function markNudge(userId: number, what: 'shown' | 'closed'): Promise<void> {
  await getOwnInviteCode(userId);
  const now = new Date();
  const column = what === 'shown' ? friendLinks.nudgeShownAt : friendLinks.nudgeClosedAt;
  await getDb()
    .update(friendLinks)
    .set(what === 'shown' ? { nudgeShownAt: now } : { nudgeClosedAt: now })
    .where(and(eq(friendLinks.userId, userId), isNull(column)));
}
