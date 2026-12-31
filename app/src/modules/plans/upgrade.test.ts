import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { planOf } from './plans';
import { days, joinedAt, makeCompany, NOW, openPlans } from './testing';
import { getUpgrade, mainExtra } from './upgrade';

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

async function pass(
  userId: number,
  companyId: number | null,
  ends: Date,
  { status = 'active', isLive = false } = {},
): Promise<void> {
  await getPool().query(
    `INSERT INTO plan_passes (user_id, company_id, plan, days, price_paise, extras, is_live, status,
       charge_id, starts_at, ends_at, paid_at, payment_started_at)
     VALUES ($1, $2, $3, 30, 99900, '{}', $4, $5, 'pay_' || random(), $6, $7, $6, $6)`,
    [
      userId,
      companyId,
      companyId ? 'hiring-30' : 'candidate-30',
      isLive,
      status,
      days(-40, ends),
      ends,
    ],
  );
}

describe('what somebody on the free plan is offered', () => {
  it('is nothing while there are no plans', async () => {
    openPlans(null);
    expect(await getUpgrade({ userId: asha }, { now: NOW })).toBeNull();
  });

  it('is the plans of their side, with the figure of the shortest pass', async () => {
    const lantern = await makeCompany('Lantern');
    expect(await getUpgrade({ userId: asha }, { now: NOW })).toEqual({
      href: '/plans/choose',
      adds: `${planOf('candidate-30')?.extras.pitch} more pitches`,
      news: null,
    });
    expect(await getUpgrade({ companyId: lantern }, { now: NOW })).toEqual({
      href: '/hiring/plans/choose',
      adds: `${planOf('hiring-30')?.extras.role_post} new roles`,
      news: null,
    });
    expect(mainExtra('candidate')).not.toMatch(/undefined|^0/);
  });

  it('has news only when the free ones run out', async () => {
    const use = (count: number) =>
      getPool().query(
        `INSERT INTO plan_uses (user_id, feature, reference, used_at)
         SELECT $1, 'pitch', 'pitch:' || random(), $2 FROM generate_series(1, $3)`,
        [asha, NOW, count],
      );
    await use(3);
    expect((await getUpgrade({ userId: asha }, { now: NOW }))?.news).toBeNull();
    await use(1);
    expect((await getUpgrade({ userId: asha }, { now: NOW }))?.news).toBe(
      '1 pitch left this month.',
    );
    await use(1);
    expect((await getUpgrade({ userId: asha }, { now: NOW }))?.news).toBe(
      'This month’s 5 free pitches are used.',
    );
  });

  it('is nothing while a pass runs, and is back the moment it ends', async () => {
    await pass(asha, null, days(1));
    expect(await getUpgrade({ userId: asha }, { now: NOW })).toBeNull();
    expect(await getUpgrade({ userId: asha }, { now: days(1) })).not.toBeNull();
  });

  it('stays when a pass was given back', async () => {
    await pass(asha, null, days(9), { status: 'refunded' });
    expect(await getUpgrade({ userId: asha }, { now: NOW })).not.toBeNull();
  });

  it('never looks at the pass of somebody else, or of their team', async () => {
    const lantern = await makeCompany('Lantern');
    const quill = await makeCompany('Quill');
    const kabir = await joinedAt('kabir', { companyId: lantern });
    await pass(kabir, lantern, days(9));
    expect(await getUpgrade({ companyId: lantern }, { now: NOW })).toBeNull();
    expect(await getUpgrade({ companyId: quill }, { now: NOW })).not.toBeNull();
    expect(await getUpgrade({ userId: kabir }, { now: NOW })).not.toBeNull();
    expect(await getUpgrade({ userId: asha }, { now: NOW })).not.toBeNull();
  });
});
