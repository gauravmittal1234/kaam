import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { useTestPorts } from '@/test/ports';
import { draftedPitch, S, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import {
  askToRead,
  createGroup,
  createInvite,
  createParty,
  getGroup,
  getParty,
  joinWithInvite,
  leaveGroup,
  listInvites,
  listMyGroups,
  listOpenGroups,
  listPagesToShare,
  markGroupRead,
  readPage,
  removeMember,
  setCountShown,
  stopReading,
  updateGroup,
} from './index';
import { candidate, memberIdOf, rejection } from './testing';

let w: PitchWorld;
let asha: number;
let ben: number;
let party: number;
let token: string;

beforeEach(async () => {
  useTestPorts();
  w = await setUpPitchWorld();
  asha = w.asha;
  await getPool().query("UPDATE users SET display_name = 'Asha Sample' WHERE id = $1", [asha]);
  ben = await candidate('ben', 'Ben Example');
  party = (await createParty(asha, { name: 'Sunday search' })).groupId;
  token = (await createInvite(asha, party, {})).token;
  await joinWithInvite(ben, token);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const seenBy = async (viewer: number, name: string) =>
  (await getParty(viewer, party))?.members.find((member) => member.displayName.startsWith(name));

describe('a search party is a small private group', () => {
  it('is never open, whatever is asked, and is not among open groups', async () => {
    await updateGroup(asha, party, { name: 'Renamed', joinMode: 'open', topics: [] });
    expect(await getGroup(asha, party)).toMatchObject({
      name: 'Renamed',
      joinMode: 'invite',
      isParty: true,
    });
    expect((await listOpenGroups(ben, {})).items).toEqual([]);
  });

  it('takes five people and no more', async () => {
    for (const label of ['c', 'd', 'e']) {
      await joinWithInvite(await candidate(label, `Person ${label}`), token);
    }
    const sixth = await candidate('f', 'Person f');
    expect((await rejection(joinWithInvite(sixth, token))).message).toContain('full');
  });

  it('has one working link: a new one turns off the one before, and it lasts a week', async () => {
    const second = await createInvite(asha, party, { expiresInDays: 30 });
    expect(second.expiresAt!.getTime() - Date.now()).toBeLessThan(7 * 86_400_000 + 1000);
    expect((await listInvites(asha, party)).filter((one) => one.isLive)).toHaveLength(1);
    const other = await candidate('c', 'Chitra');
    expect((await rejection(joinWithInvite(other, token))).code).toBe('not_found');
    await joinWithInvite(other, second.token);
  });

  it('gives an ordinary group none of this', async () => {
    const { groupId } = await createGroup(asha, { name: 'Ordinary', joinMode: 'invite' });
    expect(await getParty(asha, groupId)).toBeNull();
    expect((await rejection(setCountShown(asha, groupId, true))).code).toBe('not_found');
    expect((await rejection(askToRead(asha, groupId, 100))).code).toBe('not_found');
  });

  it('shows a stranger nothing', async () => {
    const dev = await candidate('dev', 'Dev');
    for (const call of [
      () => getParty(dev, party),
      () => setCountShown(dev, party, true),
      () => listPagesToShare(dev, party),
      () => readPage(dev, party, 100),
    ]) {
      expect((await rejection(call())).code).toBe('not_found');
    }
  });
});

describe('the weekly count', () => {
  const send = async () => {
    const pitchId = await draftedPitch(w);
    await getPool().query(
      `UPDATE pitches SET self_sent_on = (now() AT TIME ZONE 'Asia/Kolkata')::date,
         self_sent_via = 'linkedin', self_sent_stage = 'sent' WHERE id = $1`,
      [pitchId],
    );
    return pitchId;
  };

  it('is off until the person turns it on, and is off again at once', async () => {
    await send();
    expect(await seenBy(ben, 'Asha')).toMatchObject({ sentThisWeek: null, isCountShown: false });
    expect(await seenBy(asha, 'Asha')).toMatchObject({ sentThisWeek: 1, isCountShown: false });
    await setCountShown(asha, party, true);
    expect(await seenBy(ben, 'Asha')).toMatchObject({ sentThisWeek: 1 });
    // One person's switch says nothing about another's.
    expect(await seenBy(asha, 'Ben')).toMatchObject({ sentThisWeek: null });
    await setCountShown(asha, party, false);
    expect(await seenBy(ben, 'Asha')).toMatchObject({ sentThisWeek: null });
  });

  it('counts this week only, from Monday in India', async () => {
    await send();
    await setCountShown(asha, party, true);
    const later = new Date(Date.now() + 8 * 86_400_000);
    const view = await getParty(ben, party, { now: later });
    expect(view?.members.find((one) => one.isCountShown)?.sentThisWeek).toBe(0);
  });

  it('names no company and no pay', async () => {
    await send();
    await setCountShown(asha, party, true);
    const seen = JSON.stringify(await getParty(ben, party));
    expect(seen).not.toMatch(/Tidewater|Product Manager|lakh|₹/);
  });

  it('goes when they leave, and is off when they come back', async () => {
    await setCountShown(ben, party, true);
    await leaveGroup(ben, party);
    expect(await seenBy(asha, 'Ben')).toBeUndefined();
    await joinWithInvite(ben, token);
    expect(await seenBy(asha, 'Ben')).toMatchObject({ isCountShown: false, sentThisWeek: null });
  });
});

describe('asking the party to read a page', () => {
  let pitchId: number;
  beforeEach(async () => {
    pitchId = await draftedPitch(w);
  });
  const shareIt = async () => {
    await askToRead(asha, party, pitchId);
    return (await getParty(ben, party))!.pages[0]!;
  };

  it('shows the page alone, to members, only after its owner asked', async () => {
    expect((await getParty(ben, party))?.pages).toEqual([]);
    expect(await listPagesToShare(asha, party)).toMatchObject([{ pitchId }]);
    const page = await shareIt();
    expect(page).toMatchObject({ ownerName: 'Asha S.', isYours: false });
    const read = await readPage(ben, party, page.readId);
    expect(read).toMatchObject({ title: S.title });
    expect(read?.body).toContain(S.merchants);
    expect(Object.keys(read!).sort()).toEqual(
      ['body', 'companyName', 'isYours', 'ownerName', 'roleTitle', 'title'].sort(),
    );
    expect(await listPagesToShare(asha, party)).toEqual([]);
  });

  it('is only ever the owner’s to share or to stop', async () => {
    expect((await rejection(askToRead(ben, party, pitchId))).code).toBe('not_found');
    const page = await shareIt();
    expect((await rejection(stopReading(ben, page.readId))).code).toBe('not_found');
    await stopReading(asha, page.readId);
    expect(await readPage(ben, party, page.readId)).toBeNull();
    expect((await getParty(ben, party))?.pages).toEqual([]);
  });

  it('cannot be opened through another party', async () => {
    const page = await shareIt();
    const other = (await createParty(ben, { name: 'Another one' })).groupId;
    expect(await readPage(ben, other, page.readId)).toBeNull();
  });

  it('marks the group as having something new, for the others only', async () => {
    await markGroupRead(ben, party);
    await askToRead(asha, party, pitchId, { now: new Date(Date.now() + 1000) });
    expect((await listMyGroups(ben))[0]?.hasUnread).toBe(true);
  });

  it('ends when the owner leaves or is removed', async () => {
    const page = await shareIt();
    await leaveGroup(asha, party);
    expect(await readPage(ben, party, page.readId)).toBeNull();
    const { rows } = await getPool().query('SELECT 1 FROM group_page_reads');
    expect(rows).toEqual([]);
  });

  it('is closed to somebody who was removed', async () => {
    const page = await shareIt();
    await removeMember(asha, party, await memberIdOf(party, ben));
    expect((await rejection(readPage(ben, party, page.readId))).code).toBe('not_found');
  });

  it('goes with the pitch', async () => {
    await shareIt();
    const { rows } = await getPool().query(
      `SELECT confdeltype FROM pg_constraint
       WHERE conrelid = 'group_page_reads'::regclass AND confrelid = 'pitches'::regclass`,
    );
    expect(rows).toEqual([{ confdeltype: 'c' }]);
  });
});
