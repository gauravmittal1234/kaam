import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getRole } from '@/modules/roles';
import { resetPorts } from '@/ports/registry';
import { setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { createTestUser } from '@/test/users';
import { createGroup, createInvite, createPost, getPost, joinWithInvite, listFeed } from './index';
import { rejection } from './testing';

/**
 * The one thing a candidate can share into a group besides their own words: a role.
 * It is a link to the role's screen. It carries the posting's own
 * place and pay. Nothing about the sharer's pay, messages or connections goes with it.
 */

let world: PitchWorld;
let noMatches: number;
let groupId: number;

beforeEach(async () => {
  world = await setUpPitchWorld();
  noMatches = await createTestUser('nomatch');
  groupId = (
    await createGroup(world.asha, { name: 'Payments PMs', topics: [], joinMode: 'invite' })
  ).groupId;
  const { token } = await createInvite(world.asha, groupId, {});
  await joinWithInvite(noMatches, token);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('sharing a role into a group', () => {
  it('shows the role’s title and company with a link to its screen and the original posting', async () => {
    await getPool().query(
      `UPDATE roles SET pay_min = 4500000, pay_max = 6000000, pay_currency = 'INR',
         pay_interval = 'year' WHERE id = $1`,
      [world.roleId],
    );
    const { postId } = await createPost(world.asha, groupId, {
      body: 'This one looks good.',
      sharedRoleId: world.roleId,
    });
    const seen = (await listFeed(noMatches, groupId, {})).posts[0];
    expect(seen?.sharedRole).toEqual({
      roleId: world.roleId,
      title: 'Senior Product Manager, Checkout',
      companyName: 'Tidewater Pay (fictional)',
      logo: null,
      place: (await getRole(world.roleId))?.locations[0]?.indiaCity,
      // The posting's own pay, which its public page states too. Not what the sharer earns or wants.
      pay: { min: 4_500_000, max: 6_000_000, currency: 'INR', interval: 'year' },
      isOpen: true,
      postingUrl: 'https://jobs.tidewater.example/spm-checkout',
    });
    // Nothing of the sharer's match, own pay or pitch travels with it.
    const whole = await getPost(noMatches, postId as number);
    const { pay, ...shared } = whole.post.sharedRole!;
    expect(Object.keys(pay ?? {}).sort()).toEqual(['currency', 'interval', 'max', 'min']);
    expect(JSON.stringify({ ...whole, post: { ...whole.post, sharedRole: shared } })).not.toMatch(
      /"(score|reasons|pay|aiNote|state)"|salary|ctc|minimum|pitch/i,
    );
  });

  it('can be shared with no words of your own', async () => {
    const { postId } = await createPost(world.asha, groupId, {
      body: '',
      sharedRoleId: world.roleId,
    });
    expect((await getPost(world.asha, postId as number)).post).toMatchObject({
      body: '',
      sharedRole: { roleId: world.roleId },
    });
  });

  it('refuses a role that is not among the sharer’s own matches, and a role that does not exist', async () => {
    for (const sharedRoleId of [world.roleId, 2_000_000, 'abc', -1]) {
      expect(
        (await rejection(createPost(noMatches, groupId, { body: 'look', sharedRoleId }))).code,
      ).toBe('validation');
    }
    expect((await listFeed(world.asha, groupId, {})).posts).toEqual([]);
  });

  it('accepts nothing else to share: unknown fields are refused', async () => {
    for (const extra of [
      { connectionId: 100 },
      { messageId: 100 },
      { pitchId: 100 },
      { attachment: 'offer.pdf' },
      { html: '<b>x</b>' },
    ]) {
      expect(
        (await rejection(createPost(world.asha, groupId, { body: 'look', ...extra }))).code,
      ).toBe('validation');
    }
  });
});
