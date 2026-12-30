import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import '@/worker/handlers';
import { joinedAt, makeCompany, NOW, openPlans } from './testing';
import { addWish, countWishes, listWishes, tellWishes } from './wishes';

let mode = 'off';
vi.mock('@/lib/payments-mode', async (original) => ({
  ...(await original<object>()),
  paymentsMode: () => mode,
}));

let asha: number;
let sent: { to: string; subject: string; body: string }[];
beforeEach(async () => {
  await resetDatabase();
  openPlans();
  mode = 'off';
  sent = [];
  overridePorts({ notify: { send: async (mail) => void sent.push(mail as (typeof sent)[0]) } });
  asha = await joinedAt('asha');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const wish = (plan: unknown, userId = asha) => addWish(userId, { userId }, plan, { now: NOW });
const asked = async () =>
  Object.fromEntries((await countWishes()).map((one) => [one.plan, one.asked]));

describe('asking to be told when a pass can be bought', () => {
  it('is kept once for each plan, for its owner only', async () => {
    const ravi = await joinedAt('ravi');
    await wish('candidate-30');
    await wish('candidate-30');
    await wish('candidate-90');
    expect((await listWishes({ userId: asha })).sort()).toEqual(['candidate-30', 'candidate-90']);
    expect(await listWishes({ userId: ravi })).toEqual([]);
    expect(await asked()).toEqual({
      'candidate-30': 1,
      'candidate-90': 1,
      'hiring-30': 0,
      'hiring-90': 0,
    });
  });

  it('is one for a team, whoever of it asks', async () => {
    const lantern = await makeCompany('Lantern');
    const quill = await makeCompany('Quill');
    const kabir = await joinedAt('kabir', { companyId: lantern });
    const meena = await joinedAt('meena', { companyId: lantern });
    for (const id of [kabir, meena]) {
      await addWish(id, { companyId: lantern }, 'hiring-30', { now: NOW });
    }
    expect(await listWishes({ companyId: lantern })).toEqual(['hiring-30']);
    expect(await listWishes({ companyId: quill })).toEqual([]);
    expect(await listWishes({ userId: kabir })).toEqual([]);
    expect((await asked())['hiring-30']).toBe(1);
  });

  it('is refused for another side’s plan, no plan, and once passes are sold', async () => {
    for (const plan of ['hiring-30', 'nothing', '', null, { key: 'candidate-30' }]) {
      await expect(wish(plan)).rejects.toThrow(/not found/);
    }
    mode = 'live';
    await expect(wish('candidate-30')).rejects.toThrow(/can be bought now/);
    mode = 'off';
    openPlans(null);
    await expect(wish('candidate-30')).rejects.toThrow(/not found/);
    expect(await listWishes({ userId: asha })).toEqual([]);
  });
});

describe('telling them', () => {
  it('waits for real payments, then writes once to each person', async () => {
    const ravi = await joinedAt('ravi');
    await wish('candidate-30');
    await wish('candidate-90');
    await wish('candidate-90', ravi);
    for (mode of ['off', 'test']) expect(await tellWishes(NOW)).toBe(0);
    expect(sent).toEqual([]);

    mode = 'live';
    expect(await tellWishes(NOW)).toBe(2);
    expect(sent.map((mail) => mail.subject)).toEqual([
      'You can buy a pass now',
      'You can buy a pass now',
    ]);
    expect(new Set(sent.map((mail) => mail.to)).size).toBe(2);
    expect(sent[0]!.body).toContain('/plans/choose');
    expect(await tellWishes(NOW)).toBe(0);
    expect(sent).toHaveLength(2);
    expect((await countWishes())[0]).toMatchObject({ asked: 1, told: 1 });
  });

  it('sends a team to the plans of a team', async () => {
    const lantern = await makeCompany('Lantern');
    const kabir = await joinedAt('kabir', { companyId: lantern });
    await addWish(kabir, { companyId: lantern }, 'hiring-90', { now: NOW });
    mode = 'live';
    await tellWishes(NOW);
    expect(sent[0]!.body).toContain('/hiring/plans/choose');
  });
});

it('goes with the account', async () => {
  const ravi = await joinedAt('ravi');
  await wish('candidate-30');
  await wish('candidate-30', ravi);
  const step = eraseSteps().find(([name]) => name === 'plans')?.[1];
  await step?.({ userId: asha, kind: 'candidate', email: null, closedAt: NOW, now: NOW });
  const { rows } = await getPool().query('SELECT user_id FROM plan_wishes');
  expect(rows).toEqual([{ user_id: ravi }]);
});
