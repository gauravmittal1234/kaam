import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import type { OwnAiRule } from '@/lib/own-ai-rule';
import { getAllowance } from '@/modules/plans';
import { openPlans } from '@/modules/plans/testing';
import { ownAiWithPass, questionsFor } from '@/modules/plans/words';
import { resetPorts } from '@/ports/registry';
import { latestRunId, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { getPitch, letRolishWrite, mayRolishTakeOver, runPitchPrepare, startPitch } from '..';
import { inTransaction } from '../queries';
import { recordApplied } from '../self-sent';
import { mayOwnAiStart, ownAiAtLimit, ownAiNote } from './writer';

/** Does a pitch by the person's own AI use one up? Each of the three answers, end to end. */

let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld();
  openPlans('2020-01-01');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(closeDb);

function rule(value: OwnAiRule): void {
  vi.stubEnv('OWN_AI_PITCHES_COUNT', value);
  resetConfig();
}

const useUp = (count = 5, passId: number | null = null) =>
  getPool().query(
    `INSERT INTO plan_uses (user_id, feature, reference, pass_id, used_at)
     SELECT $1, 'pitch', concat('earlier:', $3::int, ':', n), $3::int, now() FROM generate_series(1, $2::int) n`,
    [world.asha, count, passId],
  );

async function givePass(): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO plan_passes (user_id, plan, days, price_paise, extras, is_live, status,
       charge_id, starts_at, ends_at, paid_at, payment_started_at)
     VALUES ($1, 'candidate-30', 30, 99900, '{"pitch": 12}', false, 'active', 'pay_test',
       now() - interval '1 day', now() + interval '29 days', now(), now())
     RETURNING id`,
    [world.asha],
  );
  return rows[0]!.id;
}

const start = (writer: 'own_ai' | 'rolish' = 'own_ai') =>
  startPitch(world.asha, world.roleId, { writer });
const allowance = () => getAllowance({ userId: world.asha }, 'pitch');
const usedNow = async () => (await allowance()).usedThisMonth;

describe('without a pass', () => {
  it.each([
    ['never', 0],
    ['without_pass', 1],
    ['always', 1],
  ] as const)('%s: one pitch uses %i', async (value, uses) => {
    rule(value);
    await start();
    expect(await usedNow()).toBe(uses);
  });

  it('goes on with none left only where it is never counted', async () => {
    await useUp();
    rule('never');
    expect(mayOwnAiStart(await allowance())).toBe(true);
    expect(ownAiAtLimit(await allowance())).toContain('can still write this one');
    await expect(start('rolish')).rejects.toThrow(/Your own AI can still write this one/);
    expect((await start()).created).toBe(true);
    expect(await usedNow()).toBe(5);
  });

  it.each([
    ['without_pass', /With a pass it is not/],
    ['always', /is counted too\.$/],
  ] as const)('%s: is refused with none left, and says why', async (value, why) => {
    await useUp();
    rule(value);
    expect(mayOwnAiStart(await allowance())).toBe(false);
    expect(ownAiAtLimit(await allowance())).toMatch(why);
    await expect(start()).rejects.toThrow(why);
    expect((await getPool().query('SELECT 1 FROM pitches')).rowCount).toBe(0);
  });
});

describe('with a pass that is used to the last one', () => {
  beforeEach(async () => {
    await useUp();
    await useUp(12, await givePass());
    expect(await allowance()).toMatchObject({ isAllowed: false, left: 0 });
  });

  it.each(['never', 'without_pass'] as const)('%s: their own AI goes on', async (value) => {
    rule(value);
    expect(mayOwnAiStart(await allowance())).toBe(true);
    const { pitchId } = await start();
    expect(await usedNow()).toBe(17);
    // Rolish writing it instead would use one, and there is none.
    await runPitchPrepare(pitchId, await latestRunId(pitchId));
    expect(await mayRolishTakeOver(world.asha, pitchId)).toBe(false);
    await expect(letRolishWrite(world.asha, pitchId)).rejects.toThrow(/are used/);
  });

  it('always: it is refused', async () => {
    rule('always');
    await expect(start()).rejects.toThrow(/is counted too\.$/);
  });
});

it('is the middle one unless the setting says otherwise, for an empty setting too', async () => {
  await start();
  expect(await usedNow()).toBe(1);
  vi.stubEnv('OWN_AI_PITCHES_COUNT', '');
  resetConfig();
  expect(ownAiNote(await allowance())).toBe('Uses one of your pitches. With a pass it does not.');
  await givePass();
  expect(ownAiNote(await allowance())).toContain('while you have a pass');
});

it('is counted once, whoever writes it in the end', async () => {
  await useUp(4);
  const { pitchId } = await start();
  await runPitchPrepare(pitchId, await latestRunId(pitchId));
  expect((await allowance()).isAllowed).toBe(false);
  // The last one was used by this pitch, so Rolish may take it over.
  expect(await mayRolishTakeOver(world.asha, pitchId)).toBe(true);
  await letRolishWrite(world.asha, pitchId);
  expect(await usedNow()).toBe(5);
});

it('keeps the choice of who writes for a pitch started after applying on another site', async () => {
  const { rows } = await getPool().query('SELECT company_id FROM roles WHERE id = $1', [
    world.roleId,
  ]);
  const role = { id: world.roleId, companyId: rows[0].company_id as number };
  await inTransaction((tx) =>
    recordApplied(tx, world.asha, role, { on: '2026-12-01', site: 'LinkedIn' }),
  );
  const { pitchId } = await start();
  await runPitchPrepare(pitchId, await latestRunId(pitchId));
  expect(await getPitch(world.asha, pitchId)).toMatchObject({ writer: 'own_ai', stage: 'waiting' });
  expect(await usedNow()).toBe(1);
  expect(world.llm.requests).toHaveLength(0);
});

it('says nothing about counting where nothing is counted', async () => {
  rule('always');
  openPlans(null);
  expect(ownAiNote(await allowance())).toBeNull();
  expect(mayOwnAiStart(await allowance())).toBe(true);
});

describe('what the plan pages say', () => {
  const said = (value: OwnAiRule, audience: 'candidate' | 'hiring' = 'candidate') =>
    questionsFor(audience, value)
      .map((one) => one.answer)
      .join(' ');
  it('follows the setting', () => {
    expect(said('never')).toContain('is not counted, with or without a pass');
    expect(said('without_pass')).toContain('not while you have a pass');
    expect(said('without_pass')).toContain('are counted again');
    expect(said('always')).toContain('uses one too, with or without a pass');
    for (const value of ['never', 'always'] as const) {
      expect(said(value)).not.toContain('are counted again');
      expect(ownAiWithPass('candidate', value)).toBeNull();
    }
    expect(ownAiWithPass('candidate', 'without_pass')).toContain('not counted while it is on');
  });
  it('is not told to a hiring team', () => {
    expect(said('without_pass', 'hiring')).not.toMatch(/own AI/);
    expect(ownAiWithPass('hiring', 'without_pass')).toBeNull();
  });
});
