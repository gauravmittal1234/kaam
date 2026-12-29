import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeWebSearch } from '@/adapters/fakes/fake-web-search';
import { resetConfig } from '@/lib/config';
import { getPool } from '@/lib/db';
import { postRole } from '@/modules/hiring';
import { addOutsideInterview } from '@/modules/interviews';
import { startPitch } from '@/modules/pitch';
import { startPrep } from '@/modules/prep';
import { overridePorts, resetPorts } from '@/ports/registry';
import { addVerifiedHiringUser } from '@/test/hiring';
import { setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { openPlans } from './testing';

/** The real places that count, one by one: what is used up stops, and what must not, does not. */

let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld();
  overridePorts({ webSearch: new FakeWebSearch({}) });
  openPlans('2020-01-01');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});

const uses = async () =>
  (await getPool().query('SELECT feature, reference FROM plan_uses ORDER BY id')).rows;
/** As if this much of the month was used already. */
const used = (feature: string, count: number, owner = 'user_id', id = world.asha) =>
  getPool().query(
    `INSERT INTO plan_uses (${owner}, feature, reference, used_at)
     SELECT $1, $2, 'earlier:' || n, now() FROM generate_series(1, $3::int) n`,
    [id, feature, count],
  );

it('counts a new pitch once, and leaves nothing behind when there is none left', async () => {
  await used('pitch', 5);
  await expect(startPitch(world.asha, world.roleId)).rejects.toThrow(/5 free pitches are used/);
  expect((await getPool().query('SELECT 1 FROM pitches')).rowCount).toBe(0);
  await getPool().query('DELETE FROM plan_uses');
  const { pitchId } = await startPitch(world.asha, world.roleId);
  expect(await uses()).toEqual([{ feature: 'pitch', reference: `pitch:${pitchId}` }]);
  // The same job again is the same pitch, with or without any left.
  await used('pitch', 4);
  expect(await startPitch(world.asha, world.roleId)).toEqual({ pitchId, created: false });
});

it('always prepares for an interview they have', async () => {
  await used('prep', 2);
  await expect(startPrep(world.asha, { roleId: world.roleId })).rejects.toThrow(
    /2 free preparations are used/,
  );
  const { interviewId } = await addOutsideInterview(world.asha, {
    companyName: 'Harbour Money',
    roleTitle: 'Product Lead',
    startsAt: new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 16),
    durationMinutes: 45,
    format: 'video',
    place: '',
    attendees: '',
    note: '',
  });
  expect((await startPrep(world.asha, { interviewId })).created).toBe(true);
  expect(await uses()).toHaveLength(2);
});

it('counts new roles for the company', async () => {
  const priya = await addVerifiedHiringUser('priya', 'priya@harbourline.example', {
    companyName: 'Harbourline (fictional)',
  });
  const role = {
    title: 'Product Manager',
    workMode: 'remote',
    location: 'India',
    description: 'Own the ledger that small merchants reconcile against, end to end, every day.',
    skills: ['SQL'],
    experienceMinYears: 2,
    experienceMaxYears: 6,
    payMinInr: 2_000_000,
    payMaxInr: 3_000_000,
    applyMethod: 'kaam',
    applyLink: null,
  };
  const { roleId } = await postRole(priya.actor, role);
  expect(await uses()).toEqual([{ feature: 'role_post', reference: `role:${roleId}` }]);
  await used('role_post', 4, 'company_id', priya.actor.companyId);
  await expect(postRole(priya.actor, { ...role, title: 'Designer' })).rejects.toThrow(
    /5 free new roles are used.*Roles that are open stay open/,
  );
});
