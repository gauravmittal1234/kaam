import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  addComment,
  createPost,
  markGroupRead,
  platformTakedown,
  sendGroupDigests,
  setGroupProfile,
} from './index';
import { hoursAfter, makeWorld, type World } from './testing';

let w: World;
let notices: Notice[];

beforeEach(async () => {
  await resetDatabase();
  notices = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
  w = await makeWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('the "new activity in your groups" email', () => {
  it('goes to members with something unread, quotes nothing and names nobody', async () => {
    const { postId } = await createPost(
      w.ben,
      w.groupId,
      { body: 'Lantern Freight (fictional) pays late. Ask for Meera.' },
      { now: hoursAfter(1) },
    );
    await addComment(w.chitra, postId as number, { body: 'Thanks Ben' }, { now: hoursAfter(2) });
    expect(await sendGroupDigests({ now: hoursAfter(3) })).toEqual({ sent: 2 });
    // Asha and Ben have something unread; Chitra wrote the latest thing.
    expect(notices.map((n) => n.to).sort()).toEqual(['asha@example.test', 'ben@example.test']);
    for (const notice of notices) {
      expect(notice.channel).toBe('email');
      expect(notice.subject).toMatch(/new activity in your groups/i);
      expect(notice.body).toMatch(/\/groups\b/);
      expect(`${notice.subject}\n${notice.body}`).not.toMatch(
        /Lantern|Meera|Ben|Chitra|Asha|Thanks|Product managers|pays late/,
      );
    }
  });

  it('is sent at most once in 24 hours, and only when something is new since the last one', async () => {
    await createPost(w.ben, w.groupId, { body: 'one' }, { now: hoursAfter(1) });
    expect(await sendGroupDigests({ now: hoursAfter(2) })).toEqual({ sent: 2 });
    await createPost(w.ben, w.groupId, { body: 'two' }, { now: hoursAfter(3) });
    expect(await sendGroupDigests({ now: hoursAfter(4) })).toEqual({ sent: 0 });
    expect(await sendGroupDigests({ now: hoursAfter(27) })).toEqual({ sent: 2 });
    // Nothing new since: nothing sent, however long it has been.
    expect(await sendGroupDigests({ now: hoursAfter(80) })).toEqual({ sent: 0 });
  });

  it('skips people who have read it, turned it off, or whose group was taken down', async () => {
    await createPost(w.ben, w.groupId, { body: 'one' }, { now: hoursAfter(1) });
    await markGroupRead(w.asha, w.groupId, { now: hoursAfter(2) });
    await setGroupProfile(w.chitra, { isDigestOn: false });
    expect(await sendGroupDigests({ now: hoursAfter(3) })).toEqual({ sent: 0 });

    await setGroupProfile(w.chitra, { isDigestOn: true });
    await platformTakedown({
      targetKind: 'group',
      targetId: w.groupId,
      reasonCode: 'terms',
      actorLabel: 'Desk',
    });
    expect(await sendGroupDigests({ now: hoursAfter(4) })).toEqual({ sent: 0 });
    expect(notices).toEqual([]);
  });

  it('never goes to a hiring account, even one with a membership row', async () => {
    await getPool().query(
      'INSERT INTO group_members (group_id, user_id, joined_at, last_read_at) VALUES ($1, $2, $3, $3)',
      [w.groupId, w.hira, hoursAfter(0)],
    );
    await getPool().query(
      `INSERT INTO group_profiles (user_id, display_name) VALUES ($1, 'Hira')`,
      [w.hira],
    );
    await createPost(w.ben, w.groupId, { body: 'one' }, { now: hoursAfter(1) });
    await sendGroupDigests({ now: hoursAfter(2) });
    expect(notices.map((n) => n.to)).not.toContain('hira@example.test');
  });

  it('a notice that cannot be sent does not stop the others', async () => {
    let calls = 0;
    overridePorts({
      notify: {
        send: async (notice) => {
          calls += 1;
          if (calls === 1) throw new Error('mail is down');
          notices.push(notice);
        },
      },
    });
    await createPost(w.ben, w.groupId, { body: 'one' }, { now: hoursAfter(1) });
    expect(await sendGroupDigests({ now: hoursAfter(2) })).toEqual({ sent: 1 });
  });
});
