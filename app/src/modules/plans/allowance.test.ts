import { afterAll, afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getDb, getPool } from '@/lib/db';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { resetDatabase } from '@/test/db';
import '@/worker/handlers';
import { arePlansOn, getAllowance, listAllowances, takeOne, type Owner } from './allowance';
import { featureOf, type FeatureKey } from './plans';
import { days, joinedAt, makeCompany, NOW, openPlans } from './testing';

let asha: number;
beforeEach(async () => {
  await resetDatabase();
  openPlans();
  asha = await joinedAt('asha');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(() => closeDb());

const take = (owner: Owner, key: FeatureKey, reference: string, now = NOW) =>
  getDb().transaction((tx) => takeOne(tx, owner, key, reference, { now }));
const uses = async () =>
  (await getPool().query('SELECT reference, pass_id FROM plan_uses ORDER BY id')).rows;
async function pass(owner: Owner, ends: Date, extras: object, over: { isLive?: boolean } = {}) {
  const companyId = 'companyId' in owner ? owner.companyId : null;
  const userId = 'userId' in owner ? owner.userId : asha;
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO plan_passes (user_id, company_id, plan, days, price_paise, extras, is_live, status,
       payment_started_at, charge_id, paid_at, starts_at, ends_at)
     VALUES ($1, $2, 'candidate-30', 30, 99900, $3, $4, 'active', $5,
       'c' || (SELECT count(*) FROM plan_passes), $5, $5, $6) RETURNING id`,
    [userId, companyId, JSON.stringify(extras), over.isLive ?? false, days(-1), ends],
  );
  return rows[0]!.id;
}

describe('while plans are off', () => {
  it.each([null, '2027-02-11'])('limits and counts nothing (%s)', async (from) => {
    openPlans(from);
    expect(arePlansOn(NOW)).toBe(false);
    for (let n = 0; n < 8; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
    expect(await uses()).toEqual([]);
    expect(await getAllowance({ userId: asha }, 'pitch', { now: NOW })).toMatchObject({
      isAllowed: true,
      left: null,
    });
  });
});

describe('what is free', () => {
  it('counts down, then refuses with what is left to do', async () => {
    for (let n = 0; n < 5; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
    expect(await getAllowance({ userId: asha }, 'pitch', { now: NOW })).toMatchObject({
      isAllowed: false,
      left: 0,
      freeAgainOn: '2027-03-01',
    });
    await expect(take({ userId: asha }, 'pitch', 'pitch:9')).rejects.toMatchObject({
      code: 'rate_limited',
      message: expect.stringMatching(
        /^This month’s 5 free pitches are used\. 5 pitches more come on Mon 1 Mar 2027\. Every pitch you have started stays open/,
      ),
    });
    // Another thing has its own count, and another person too.
    await take({ userId: asha }, 'prep', 'prep:1');
    await take({ userId: await joinedAt('dev') }, 'pitch', 'pitch:9');
  });

  it('starts again with the month in India', async () => {
    const late = new Date('2027-02-28T18:29:00Z');
    for (let n = 0; n < 5; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`, late);
    await expect(take({ userId: asha }, 'pitch', 'pitch:5', late)).rejects.toThrow();
    await take({ userId: asha }, 'pitch', 'pitch:5', new Date('2027-02-28T18:30:00Z'));
  });

  it('counts the same thing once, also when the last one is asked for twice', async () => {
    for (let n = 0; n < 5; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
    await take({ userId: asha }, 'pitch', 'pitch:4');
    expect(await uses()).toHaveLength(5);
  });

  it('gives the last one to one of two at once', async () => {
    for (let n = 0; n < 4; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
    const both = await Promise.allSettled([
      take({ userId: asha }, 'pitch', 'pitch:a'),
      take({ userId: asha }, 'pitch', 'pitch:b'),
    ]);
    expect(both.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('uses nothing when what it was for did not happen', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await takeOne(tx, { userId: asha }, 'pitch', 'pitch:1', { now: NOW });
        throw new Error('no');
      }),
    ).rejects.toThrow('no');
    expect(await uses()).toEqual([]);
  });

  it('does not touch what is not ready yet', async () => {
    const feature = featureOf('practice_answer');
    feature.isReady = false;
    onTestFinished(() => {
      feature.isReady = true;
    });
    for (let n = 0; n < 30; n += 1) {
      await take({ userId: asha }, 'practice_answer', `practice:${n}`);
    }
    expect(await uses()).toEqual([]);
    const shown = await listAllowances({ userId: asha }, { now: NOW });
    expect(shown.map((one) => one.feature.key)).toEqual(['pitch', 'prep', 'linkedin_rewrite']);
  });
});

describe('who was here before', () => {
  it('keeps what they had', async () => {
    const early = await joinedAt('early', { joined: new Date('2027-01-31T18:29:00Z') });
    for (let n = 0; n < 9; n += 1) await take({ userId: early }, 'pitch', `pitch:${n}`);
    expect(await getAllowance({ userId: early }, 'pitch', { now: NOW })).toMatchObject({
      isAllowed: true,
      left: null,
    });
    // The first minute of the day itself is after.
    const first = await joinedAt('first', { joined: new Date('2027-01-31T18:30:00Z') });
    expect(await getAllowance({ userId: first }, 'pitch', { now: NOW })).toMatchObject({ left: 5 });
  });

  it('goes by the company for a team, which shares one count', async () => {
    const old = await makeCompany('Tidewater');
    await joinedAt('priya', { joined: days(-60), companyId: old });
    expect((await getAllowance({ companyId: old }, 'role_post', { now: NOW })).left).toBeNull();
    const young = await makeCompany('Lantern');
    await joinedAt('ravi', { companyId: young });
    for (let n = 0; n < 5; n += 1) await take({ companyId: young }, 'role_post', `role:${n}`);
    await expect(take({ companyId: young }, 'role_post', 'role:5')).rejects.toThrow(
      /5 free new roles are used/,
    );
  });
});

describe('with a pass', () => {
  it('uses what is free first, then the pass that ends first', async () => {
    const later = await pass({ userId: asha }, days(40), { pitch: 2 });
    const sooner = await pass({ userId: asha }, days(5), { pitch: 1 });
    for (let n = 0; n < 8; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
    expect((await uses()).map((use) => use.pass_id)).toEqual([
      ...Array(5).fill(null),
      sooner,
      later,
      later,
    ]);
    await expect(take({ userId: asha }, 'pitch', 'pitch:8')).rejects.toThrow(
      'This month’s 5 free pitches and everything in your pass are used.',
    );
  });

  it('stops with its last day, and leaves what is free', async () => {
    await pass({ userId: asha }, days(3), { pitch: 10 });
    expect((await getAllowance({ userId: asha }, 'pitch', { now: NOW })).left).toBe(15);
    expect((await getAllowance({ userId: asha }, 'pitch', { now: days(3) })).left).toBe(5);
  });

  it('counts a test pass for nothing once payments are real', async () => {
    await pass({ userId: asha }, days(3), { pitch: 10 }, { isLive: true });
    expect((await getAllowance({ userId: asha }, 'pitch', { now: NOW })).left).toBe(5);
  });

  it('keeps a person’s own pass and their company’s apart', async () => {
    const company = await makeCompany('Lantern');
    await pass({ companyId: company }, days(9), { pitch: 10, role_post: 3 });
    expect((await getAllowance({ userId: asha }, 'pitch', { now: NOW })).left).toBe(5);
    expect((await getAllowance({ companyId: company }, 'role_post', { now: NOW })).left).toBe(8);
  });
});

it('is erased with the account, while the purchase stays', async () => {
  await pass({ userId: asha }, days(3), { pitch: 10 });
  for (let n = 0; n < 6; n += 1) await take({ userId: asha }, 'pitch', `pitch:${n}`);
  const step = eraseSteps().find(([name]) => name === 'plans')?.[1];
  await step!({ userId: asha, kind: 'candidate', email: null, closedAt: NOW, now: NOW });
  expect(await uses()).toEqual([]);
  expect((await getPool().query('SELECT 1 FROM plan_passes')).rowCount).toBe(1);
});
