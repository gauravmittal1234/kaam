import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import { GROUP_MAX_MEMBERS, GROUPS_CREATED_PER_DAY, GROUPS_PER_CANDIDATE } from './constants';
import {
  blockMember,
  createGroup,
  createInvite,
  getGroup,
  getGroupProfile,
  joinOpenGroup,
  joinWithInvite,
  leaveGroup,
  listInvites,
  listMembers,
  listMyGroups,
  listOpenGroups,
  previewInvite,
  removeMember,
  repairOwnerlessGroups,
  revokeInvite,
  setGroupProfile,
  setMemberRole,
  transferOwnership,
  unblockMember,
  updateGroup,
} from './index';

const INPUT = {
  name: 'Product managers, Bengaluru',
  description: 'PMs sharing roles and interview notes.',
  topics: ['product', 'interview_prep'],
  joinMode: 'invite',
};
const NOW = new Date('2026-12-26T06:00:00Z');
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

let asha: number;
let ben: number;
let chitra: number;
let hira: number;

const rejection = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error('did not throw');
};
async function candidate(label: string, name: string | null): Promise<number> {
  const id = await createTestUser(label);
  await getPool().query('UPDATE users SET display_name = $2 WHERE id = $1', [id, name]);
  return id;
}
const memberId = async (groupId: number, userId: number): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
    [groupId, userId],
  );
  return (rows[0] as { id: number }).id;
};
const roles = async (groupId: number) =>
  Object.fromEntries(
    (
      await getPool().query<{ user_id: number; role: string }>(
        'SELECT user_id, role FROM group_members WHERE group_id = $1 AND left_at IS NULL AND removed_at IS NULL',
        [groupId],
      )
    ).rows.map((row) => [row.user_id, row.role]),
  );
/** An invite-only group owned by Asha with Ben and Chitra in it. */
async function groupOfThree(): Promise<number> {
  const { groupId } = await createGroup(asha, INPUT, { now: NOW });
  const { token } = await createInvite(asha, groupId, {}, { now: NOW });
  await joinWithInvite(ben, token, { now: later(1) });
  await joinWithInvite(chitra, token, { now: later(2) });
  return groupId;
}

beforeEach(async () => {
  await resetDatabase();
  asha = await candidate('asha', 'Asha Sample');
  ben = await candidate('ben', 'Ben Example');
  chitra = await candidate('chitra', null);
  hira = await createTestUser('hira', 'hiring');
});
afterAll(() => closeDb());

describe('creating a group', () => {
  it('makes the creator its owner and gives them a display name', async () => {
    const { groupId } = await createGroup(asha, INPUT, { now: NOW });
    const group = await getGroup(asha, groupId);
    expect(group).toMatchObject({
      groupId,
      isParty: false,
      name: INPUT.name,
      description: INPUT.description,
      topics: ['product', 'interview_prep'],
      joinMode: 'invite',
      isMember: true,
      role: 'owner',
      memberCount: 1,
    });
    expect(await getGroupProfile(asha)).toMatchObject({ displayName: 'Asha S.', isDigestOn: true });
    expect(await listMyGroups(asha)).toHaveLength(1);
    expect(await listMyGroups(ben)).toEqual([]);
  });

  it('validates the name, description, topics and kind', async () => {
    for (const bad of [
      { ...INPUT, name: 'ab' },
      { ...INPUT, name: 'x'.repeat(81) },
      { ...INPUT, description: 'x'.repeat(501) },
      { ...INPUT, topics: ['astrology'] },
      { ...INPUT, topics: ['product', 'design', 'data', 'finance', 'freshers', 'engineering'] },
      { ...INPUT, joinMode: 'public' },
      null,
    ]) {
      expect((await rejection(createGroup(asha, bad, { now: NOW }))).code).toBe('validation');
    }
  });

  it('holds a daily limit on new groups', async () => {
    for (let i = 0; i < GROUPS_CREATED_PER_DAY; i++) await createGroup(asha, INPUT, { now: NOW });
    expect((await rejection(createGroup(asha, INPUT, { now: later(1) }))).code).toBe(
      'rate_limited',
    );
    await createGroup(asha, INPUT, { now: later(25) });
  });

  it('lets only the owner change it', async () => {
    const groupId = await groupOfThree();
    await updateGroup(asha, groupId, { ...INPUT, name: 'PMs of Bengaluru', joinMode: 'open' });
    expect(await getGroup(ben, groupId)).toMatchObject({
      name: 'PMs of Bengaluru',
      joinMode: 'open',
    });
    expect((await rejection(updateGroup(ben, groupId, INPUT))).code).toBe('forbidden');
    const stranger = await candidate('dev', 'Dev Stranger');
    expect((await rejection(updateGroup(stranger, groupId, INPUT))).code).toBe('not_found');
  });
});

describe('display names', () => {
  it('can be changed, and shows nothing else about a person', async () => {
    const groupId = await groupOfThree();
    await setGroupProfile(ben, { displayName: '  Ben from Pune ' });
    const members = await listMembers(asha, groupId);
    expect(members.map((member) => [member.displayName, member.role, member.isYou])).toEqual([
      ['Asha S.', 'owner', true],
      ['Ben from Pune', 'member', false],
      ['Candidate', 'member', false],
    ]);
    // Display name and join date only: no email, no user id, nothing about work or pay.
    for (const member of members) {
      expect(Object.keys(member).sort()).toEqual(
        ['displayName', 'isBlockedByYou', 'isYou', 'joinedAt', 'memberId', 'role'].sort(),
      );
    }
    expect(JSON.stringify(members)).not.toMatch(/example\.test|@/);
    expect((await rejection(setGroupProfile(ben, { displayName: 'x' }))).code).toBe('validation');
    expect((await rejection(setGroupProfile(ben, { displayName: 'ben@example.org' }))).code).toBe(
      'validation',
    );
    await setGroupProfile(ben, { isDigestOn: false });
    expect(await getGroupProfile(ben)).toEqual({ displayName: 'Ben from Pune', isDigestOn: false });
  });
});

describe('open groups', () => {
  it('can be found and joined by any candidate; invite-only groups cannot', async () => {
    const open = (await createGroup(asha, { ...INPUT, joinMode: 'open' }, { now: NOW })).groupId;
    const closed = (await createGroup(asha, INPUT, { now: NOW })).groupId;
    const listed = await listOpenGroups(ben, {});
    expect(listed.items.map((item) => item.groupId)).toEqual([open]);
    expect(listed.items[0]).toMatchObject({ name: INPUT.name, memberCount: 1, isMember: false });
    expect((await listOpenGroups(ben, { topic: 'design' })).items).toEqual([]);
    expect((await listOpenGroups(ben, { topic: 'product' })).items).toHaveLength(1);
    // By a word of its name or of what it is for; a wildcard is only a character.
    const [found] = listed.items;
    const word = found!.name.slice(1, 5).toUpperCase();
    expect((await listOpenGroups(ben, { words: word })).items).toHaveLength(1);
    expect((await listOpenGroups(ben, { words: '%' })).items).toEqual([]);
    expect((await listOpenGroups(ben, { words: 'zebra' })).items).toEqual([]);
    // A non-member sees what an open group is, and nothing of an invite-only one.
    expect(await getGroup(ben, open)).toMatchObject({
      isMember: false,
      role: null,
      name: INPUT.name,
    });
    expect(await getGroup(ben, closed)).toBeNull();
    expect((await rejection(listMembers(ben, open))).code).toBe('not_found');

    await joinOpenGroup(ben, open, { now: later(1) });
    expect(await getGroup(ben, open)).toMatchObject({
      isMember: true,
      role: 'member',
      memberCount: 2,
    });
    // Joining twice changes nothing.
    await joinOpenGroup(ben, open, { now: later(2) });
    expect((await getGroup(ben, open))?.memberCount).toBe(2);
    expect((await rejection(joinOpenGroup(ben, closed))).code).toBe('not_found');
    expect((await rejection(joinOpenGroup(ben, 99_999))).code).toBe('not_found');
  });
});

describe('invite links', () => {
  it('are long random tokens, stored only as a hash', async () => {
    const { groupId } = await createGroup(asha, INPUT, { now: NOW });
    const { token } = await createInvite(asha, groupId, {}, { now: NOW });
    // 32 random bytes in URL-safe base64: 256 bits, nothing about anyone.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const other = await createInvite(asha, groupId, {}, { now: NOW });
    expect(other.token).not.toBe(token);
    const stored = JSON.stringify((await getPool().query('SELECT * FROM group_invites')).rows);
    expect(stored).not.toContain(token);
    expect(JSON.stringify(await listInvites(asha, groupId))).not.toContain(token);
  });

  it('let a candidate see what they are joining, then join', async () => {
    const { groupId } = await createGroup(asha, INPUT, { now: NOW });
    const { token } = await createInvite(asha, groupId, {}, { now: NOW });
    expect(await previewInvite(ben, token, { now: later(1) })).toEqual({
      groupId,
      name: INPUT.name,
      description: INPUT.description,
      topics: INPUT.topics,
      isParty: false,
      memberCount: 1,
      isMember: false,
    });
    expect(await joinWithInvite(ben, token, { now: later(1) })).toEqual({ groupId });
    expect(await roles(groupId)).toEqual({ [asha]: 'owner', [ben]: 'member' });
    expect((await previewInvite(ben, token, { now: later(1) }))?.isMember).toBe(true);
  });

  it('stop working when revoked, expired, wrong, or when the group is full', async () => {
    const { groupId } = await createGroup(asha, INPUT, { now: NOW });
    const week = await createInvite(asha, groupId, { expiresInDays: 7 }, { now: NOW });
    expect(await previewInvite(ben, week.token, { now: later(24 * 7 + 1) })).toBeNull();
    expect(
      (await rejection(joinWithInvite(ben, week.token, { now: later(24 * 7 + 1) }))).code,
    ).toBe('not_found');
    const gone = await createInvite(asha, groupId, {}, { now: NOW });
    await revokeInvite(asha, groupId, gone.inviteId, { now: later(1) });
    expect((await rejection(joinWithInvite(ben, gone.token, { now: later(2) }))).code).toBe(
      'not_found',
    );
    for (const bad of ['', 'short', 'x'.repeat(43), `${week.token}x`, null]) {
      expect(await previewInvite(ben, bad as string)).toBeNull();
      expect((await rejection(joinWithInvite(ben, bad as string))).code).toBe('not_found');
    }
    expect(await roles(groupId)).toEqual({ [asha]: 'owner' });

    // A full group.
    const live = await createInvite(asha, groupId, {}, { now: NOW });
    await getPool().query(
      `INSERT INTO users (email, kind) SELECT 'filler' || n || '@example.test', 'candidate'
       FROM generate_series(1, $1) AS n`,
      [GROUP_MAX_MEMBERS - 1],
    );
    await getPool().query(
      `INSERT INTO group_members (group_id, user_id)
       SELECT $1, id FROM users WHERE email LIKE 'filler%'`,
      [groupId],
    );
    const full = await rejection(joinWithInvite(ben, live.token, { now: later(1) }));
    expect(full).toMatchObject({ code: 'conflict', message: expect.stringMatching(/full/i) });
  });

  it('can be made, listed and revoked only by the owner or a moderator', async () => {
    const groupId = await groupOfThree();
    expect((await rejection(createInvite(ben, groupId, {}))).code).toBe('forbidden');
    expect((await rejection(listInvites(ben, groupId))).code).toBe('forbidden');
    const [first] = await listInvites(asha, groupId);
    expect((await rejection(revokeInvite(ben, groupId, first?.inviteId as number))).code).toBe(
      'forbidden',
    );
    await setMemberRole(asha, groupId, await memberId(groupId, ben), 'moderator');
    await createInvite(ben, groupId, {});
    expect(await listInvites(ben, groupId)).toHaveLength(2);
    const stranger = await candidate('dev', 'Dev Stranger');
    expect((await rejection(createInvite(stranger, groupId, {}))).code).toBe('not_found');
    // An invite of another group cannot be revoked through this one.
    const mine = (await createGroup(stranger, INPUT, { now: NOW })).groupId;
    expect((await rejection(revokeInvite(stranger, mine, first?.inviteId as number))).code).toBe(
      'not_found',
    );
  });

  it('refuses an invalid expiry and too many live links', async () => {
    const { groupId } = await createGroup(asha, INPUT, { now: NOW });
    expect((await rejection(createInvite(asha, groupId, { expiresInDays: 3 }))).code).toBe(
      'validation',
    );
    for (let i = 0; i < 5; i++) await createInvite(asha, groupId, {}, { now: NOW });
    expect((await rejection(createInvite(asha, groupId, {}, { now: NOW }))).code).toBe('conflict');
  });
});

describe('how many groups', () => {
  it('a candidate can be in', async () => {
    await getPool().query(
      `WITH made AS (
         INSERT INTO groups (name, join_mode, created_by_user_id)
         SELECT 'Group ' || n, 'open', $1 FROM generate_series(1, $2) AS n RETURNING id)
       INSERT INTO group_members (group_id, user_id) SELECT id, $3 FROM made`,
      [chitra, GROUPS_PER_CANDIDATE, ben],
    );
    const one = (await createGroup(asha, { ...INPUT, joinMode: 'open' }, { now: NOW })).groupId;
    expect((await rejection(joinOpenGroup(ben, one))).code).toBe('conflict');
    expect((await rejection(createGroup(ben, INPUT, { now: NOW }))).code).toBe('conflict');
  });
});

describe('roles, removal and leaving', () => {
  it('the owner makes and unmakes moderators; nobody else can', async () => {
    const groupId = await groupOfThree();
    const [benM, chitraM, ashaM] = [
      await memberId(groupId, ben),
      await memberId(groupId, chitra),
      await memberId(groupId, asha),
    ];
    await setMemberRole(asha, groupId, benM, 'moderator');
    expect((await roles(groupId))[ben]).toBe('moderator');
    expect((await rejection(setMemberRole(ben, groupId, chitraM, 'moderator'))).code).toBe(
      'forbidden',
    );
    expect((await rejection(setMemberRole(asha, groupId, ashaM, 'member'))).code).toBe(
      'validation',
    );
    expect((await rejection(setMemberRole(asha, groupId, benM, 'owner' as never))).code).toBe(
      'validation',
    );
    await setMemberRole(asha, groupId, benM, 'member');
    expect((await roles(groupId))[ben]).toBe('member');
  });

  it('a moderator can remove a member but not the owner or another moderator; a removed member cannot return', async () => {
    const groupId = await groupOfThree();
    const { token } = await createInvite(asha, groupId, {}, { now: NOW });
    const [benM, chitraM, ashaM] = [
      await memberId(groupId, ben),
      await memberId(groupId, chitra),
      await memberId(groupId, asha),
    ];
    expect((await rejection(removeMember(ben, groupId, chitraM))).code).toBe('forbidden');
    await setMemberRole(asha, groupId, benM, 'moderator');
    expect((await rejection(removeMember(ben, groupId, ashaM))).code).toBe('forbidden');
    await removeMember(ben, groupId, chitraM, { now: later(3) });
    expect(await roles(groupId)).toEqual({ [asha]: 'owner', [ben]: 'moderator' });
    expect(await getGroup(chitra, groupId)).toBeNull();
    expect((await rejection(joinWithInvite(chitra, token, { now: later(4) }))).code).toBe(
      'not_found',
    );
    await removeMember(asha, groupId, benM, { now: later(5) });
    expect(await roles(groupId)).toEqual({ [asha]: 'owner' });
    expect((await rejection(removeMember(asha, groupId, ashaM))).code).toBe('validation');
  });

  it('a member of one group cannot act on a member of another', async () => {
    const groupId = await groupOfThree();
    const stranger = await candidate('dev', 'Dev Stranger');
    const other = (await createGroup(stranger, INPUT, { now: NOW })).groupId;
    const benM = await memberId(groupId, ben);
    // Dev owns another group; Ben's membership id means nothing there.
    expect((await rejection(removeMember(stranger, other, benM))).code).toBe('not_found');
    expect((await rejection(setMemberRole(stranger, other, benM, 'moderator'))).code).toBe(
      'not_found',
    );
    expect((await rejection(transferOwnership(stranger, other, benM))).code).toBe('not_found');
    expect((await rejection(removeMember(stranger, groupId, benM))).code).toBe('not_found');
    expect((await rejection(blockMember(stranger, groupId, benM))).code).toBe('not_found');
    expect((await roles(groupId))[ben]).toBe('member');
  });

  it('a member can leave and come back', async () => {
    const groupId = await groupOfThree();
    const { token } = await createInvite(asha, groupId, {}, { now: NOW });
    expect(await leaveGroup(ben, groupId, { now: later(3) })).toEqual({ closed: false });
    expect(await getGroup(ben, groupId)).toBeNull();
    expect((await rejection(leaveGroup(ben, groupId))).code).toBe('not_found');
    await joinWithInvite(ben, token, { now: later(4) });
    expect((await roles(groupId))[ben]).toBe('member');
  });

  it('when the owner leaves, the longest-standing moderator takes over, else the longest-standing member', async () => {
    const groupId = await groupOfThree();
    await setMemberRole(asha, groupId, await memberId(groupId, chitra), 'moderator');
    await leaveGroup(asha, groupId, { now: later(3) });
    expect(await roles(groupId)).toEqual({ [ben]: 'member', [chitra]: 'owner' });
    await leaveGroup(chitra, groupId, { now: later(4) });
    expect(await roles(groupId)).toEqual({ [ben]: 'owner' });
  });

  it('when the last member leaves, the group is closed and its links stop working', async () => {
    const { groupId } = await createGroup(asha, { ...INPUT, joinMode: 'open' }, { now: NOW });
    const { token } = await createInvite(asha, groupId, {}, { now: NOW });
    expect(await leaveGroup(asha, groupId, { now: later(1) })).toEqual({ closed: true });
    expect(await getGroup(ben, groupId)).toBeNull();
    expect((await listOpenGroups(ben, {})).items).toEqual([]);
    expect(await previewInvite(ben, token, { now: later(2) })).toBeNull();
    expect((await rejection(joinOpenGroup(ben, groupId))).code).toBe('not_found');
  });

  it('the owner can hand the group to another member', async () => {
    const groupId = await groupOfThree();
    await transferOwnership(asha, groupId, await memberId(groupId, ben));
    expect(await roles(groupId)).toEqual({
      [asha]: 'moderator',
      [ben]: 'owner',
      [chitra]: 'member',
    });
    expect(
      (await rejection(transferOwnership(asha, groupId, await memberId(groupId, chitra)))).code,
    ).toBe('forbidden');
  });

  it('a group left with no owner gets one, or is closed when nobody is left', async () => {
    const groupId = await groupOfThree();
    const empty = (await createGroup(asha, INPUT, { now: NOW })).groupId;
    // As if the owner's membership ended some other way (an account removed, say).
    await getPool().query(`UPDATE group_members SET removed_at = now() WHERE user_id = $1`, [asha]);
    expect(await repairOwnerlessGroups({ now: later(5) })).toEqual({ promoted: 1, closed: 1 });
    expect(await roles(groupId)).toEqual({ [ben]: 'owner', [chitra]: 'member' });
    expect(await getGroup(ben, empty)).toBeNull();
    expect(await repairOwnerlessGroups({ now: later(6) })).toEqual({ promoted: 0, closed: 0 });
  });
});

describe('blocking', () => {
  it('marks a member as blocked for the caller only, and can be undone', async () => {
    const groupId = await groupOfThree();
    const benM = await memberId(groupId, ben);
    await blockMember(asha, groupId, benM);
    await blockMember(asha, groupId, benM);
    const seenByAsha = await listMembers(asha, groupId);
    expect(seenByAsha.find((member) => member.memberId === benM)?.isBlockedByYou).toBe(true);
    const seenByChitra = await listMembers(chitra, groupId);
    expect(seenByChitra.every((member) => !member.isBlockedByYou)).toBe(true);
    await unblockMember(asha, groupId, benM);
    expect((await listMembers(asha, groupId)).every((member) => !member.isBlockedByYou)).toBe(true);
    expect((await rejection(blockMember(asha, groupId, await memberId(groupId, asha)))).code).toBe(
      'validation',
    );
  });
});

describe('hiring accounts', () => {
  it('are refused by every function, even with a valid invite link', async () => {
    const open = (await createGroup(asha, { ...INPUT, joinMode: 'open' }, { now: NOW })).groupId;
    const { token } = await createInvite(asha, open, {}, { now: NOW });
    const ashaM = await memberId(open, asha);
    const calls: [string, () => Promise<unknown>][] = [
      ['createGroup', () => createGroup(hira, INPUT)],
      ['updateGroup', () => updateGroup(hira, open, INPUT)],
      ['getGroup', () => getGroup(hira, open)],
      ['listMyGroups', () => listMyGroups(hira)],
      ['listOpenGroups', () => listOpenGroups(hira, {})],
      ['joinOpenGroup', () => joinOpenGroup(hira, open)],
      ['previewInvite', () => previewInvite(hira, token)],
      ['joinWithInvite', () => joinWithInvite(hira, token)],
      ['createInvite', () => createInvite(hira, open, {})],
      ['listInvites', () => listInvites(hira, open)],
      ['revokeInvite', () => revokeInvite(hira, open, 100)],
      ['listMembers', () => listMembers(hira, open)],
      ['leaveGroup', () => leaveGroup(hira, open)],
      ['setMemberRole', () => setMemberRole(hira, open, ashaM, 'moderator')],
      ['transferOwnership', () => transferOwnership(hira, open, ashaM)],
      ['removeMember', () => removeMember(hira, open, ashaM)],
      ['blockMember', () => blockMember(hira, open, ashaM)],
      ['unblockMember', () => unblockMember(hira, open, ashaM)],
      ['getGroupProfile', () => getGroupProfile(hira)],
      ['setGroupProfile', () => setGroupProfile(hira, { displayName: 'Hira H.' })],
    ];
    for (const [name, call] of calls) {
      expect((await rejection(call())).code, name).toBe('forbidden');
    }
    // Even a membership row written some other way opens nothing for a hiring account.
    await getPool().query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [
      open,
      hira,
    ]);
    expect((await rejection(getGroup(hira, open))).code).toBe('forbidden');
    expect((await rejection(listMembers(hira, open))).code).toBe('forbidden');
  });
});
