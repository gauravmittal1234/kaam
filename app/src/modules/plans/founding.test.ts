import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { ledgerTotals } from '@/modules/ledger';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { getAllowance } from './allowance';
import {
  acceptFounding,
  countPlacesLeft,
  endFounding,
  getFoundingOffer,
  getFoundingPlace,
  listFounding,
  loadReplies,
  monthsAfter,
  replyBy,
  setFoundingNaming,
} from './founding';
import { listMade } from './made';
import { answerRefund, askForRefund, buyPass, listPasses, loadPass } from './passes';
import { FOUNDING } from './plans';
import {
  days,
  joinedAt,
  makeCompany,
  NOW,
  openFounding,
  openPlans,
  reviewedCompany,
} from './testing';
import { runPlansUpkeep } from './upkeep';

const TEAM = { plan: 'hiring-30', pricePaise: 2_999_00 };
let companyId: number;
let meera: number;
let sent: { to: string; subject: string; body: string }[];
beforeEach(async () => {
  await resetDatabase();
  openFounding();
  sent = [];
  overridePorts({ notify: { send: async (mail) => void sent.push(mail as (typeof sent)[0]) } });
  companyId = await reviewedCompany('Lantern');
  meera = await joinedAt('meera', { companyId });
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const actor = () => ({ userId: meera, companyId });
const accept = (mayBeNamed = false, now = NOW) => acceptFounding(actor(), { mayBeNamed }, { now });
const rolesLeft = async (now = NOW) =>
  (await getAllowance({ companyId }, 'role_post', { now })).left;

/** Places taken by companies that were here before. */
async function takePlaces(count: number) {
  await getPool().query(
    `WITH c AS (INSERT INTO companies (name, website_domain, reviewed_at)
         SELECT 'Early ' || n, 'early' || n || '.example', now() FROM generate_series(1, $1::int) n
         RETURNING id),
       p AS (INSERT INTO plan_passes (user_id, company_id, kind, plan, price_paise, days, extras,
           is_live, status, payment_started_at, starts_at, ends_at)
         SELECT $2, id, 'granted', 'hiring-90', 0, 181, '{}', false, 'active', $3, $3,
           $3::timestamptz + interval '181 days' FROM c RETURNING id, company_id)
     INSERT INTO founding_places (place, company_id, pass_id, accepted_at, naming_chosen_at)
     SELECT row_number() OVER (), company_id, id, $3, $3 FROM p`,
    [count, meera, NOW],
  );
}

describe('taking a place', () => {
  it('is not there while the setting is off, and nothing can be taken', async () => {
    vi.stubEnv('FOUNDING_OFFER', '');
    openPlans();
    expect(await getFoundingOffer(companyId, { now: NOW })).toBeNull();
    await expect(accept()).rejects.toThrow();
    expect(await countPlacesLeft()).toBe(100);
    vi.stubEnv('FOUNDING_OFFER', 'yes');
    openPlans(null);
    await expect(accept()).rejects.toThrow();
  });

  it('gives six months and what two passes add, and no money moves', async () => {
    expect(await getFoundingOffer(companyId, { now: NOW })).toMatchObject({
      left: 100,
      place: null,
      isReviewed: true,
    });
    expect(await accept()).toEqual({ place: 1, created: true });
    const [pass] = await listPasses({ companyId });
    expect(pass).toMatchObject({
      kind: 'granted',
      pricePaise: 0,
      chargeId: null,
      endsAt: new Date('2027-08-10T18:30:00Z'), // to the end of 10 August in India
      extras: { role_post: 90, people_invite: 400, scorecard_role: 90 },
    });
    expect(await rolesLeft()).toBe(95);
    expect(await countPlacesLeft()).toBe(99);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
    expect((await getPool().query('SELECT 1 FROM ledger_transactions')).rowCount).toBe(0);
    expect(sent.map((mail) => mail.subject)).toEqual(['The founding offer is on for your team']);
  });

  it('is one place for a company, however often and by whomever it is pressed', async () => {
    const other = { userId: await joinedAt('ravi', { companyId }), companyId };
    const all = await Promise.all([
      accept(),
      accept(),
      acceptFounding(other, { mayBeNamed: true }, { now: NOW }),
    ]);
    expect(all.filter((one) => one.created)).toHaveLength(1);
    expect(await countPlacesLeft()).toBe(99);
    expect(await listPasses({ companyId })).toHaveLength(1);
  });

  it('gives the hundredth place to one company when five want it at once', async () => {
    await takePlaces(FOUNDING.places - 1);
    const companies = await Promise.all(['A', 'B', 'C', 'D', 'E'].map(reviewedCompany));
    const results = await Promise.allSettled(
      companies.map((id) =>
        acceptFounding({ userId: meera, companyId: id }, { mayBeNamed: false }, { now: NOW }),
      ),
    );
    const won = results.filter((one) => one.status === 'fulfilled');
    expect(won.map((one) => one.value)).toEqual([{ place: 100, created: true }]);
    for (const one of results) {
      if (one.status === 'rejected') expect(String(one.reason)).toContain('places are taken');
    }
    expect(await countPlacesLeft()).toBe(0);
    // Who got none has no pass either.
    const { rowCount } = await getPool().query(
      'SELECT 1 FROM plan_passes WHERE company_id = ANY($1::int[])',
      [companies],
    );
    expect(rowCount).toBe(1);
  });

  it('is only for a company Rolish has reviewed and does not hold', async () => {
    const newcomer = await makeCompany('Newcomer');
    const set = (change: string) =>
      getPool().query(`UPDATE companies SET ${change} WHERE id = $1`, [newcomer]);
    await set(`created_by_user_id = ${meera}`);
    const take = (id: number) =>
      acceptFounding({ userId: meera, companyId: id }, { mayBeNamed: false }, { now: NOW });
    await expect(take(newcomer)).rejects.toThrow('review your company first');
    await set(`reviewed_at = now(), held_at = now(), hold_reason = 'other', held_by = 'staff:1'`);
    await expect(take(newcomer)).rejects.toThrow('review your company first');
    expect(await countPlacesLeft()).toBe(100);
  });

  it('follows a pass that was paid for, so that no day is lost', async () => {
    await buyPass(meera, { companyId }, TEAM, { now: NOW });
    await accept();
    const [grant] = await listPasses({ companyId });
    expect(grant?.endsAt).toEqual(new Date('2027-09-12T18:30:00Z')); // 12 March, and six months
  });
});

describe('the name', () => {
  it('is no unless they say yes, and can be taken back', async () => {
    await accept();
    expect((await getFoundingPlace(companyId))?.mayBeNamed).toBe(false);
    await setFoundingNaming(actor(), true);
    expect((await getFoundingPlace(companyId))?.mayBeNamed).toBe(true);
    await setFoundingNaming(actor(), false);
    expect((await getFoundingPlace(companyId))?.mayBeNamed).toBe(false);
    // The offer is the same without it.
    expect(await rolesLeft()).toBe(95);
  });

  it('cannot be set for a company without a place', async () => {
    const other = await reviewedCompany('Other');
    await expect(setFoundingNaming({ userId: meera, companyId: other }, true)).rejects.toThrow();
  });
});

describe('the end', () => {
  it('writes once two weeks before, ends by itself, and books and charges nothing', async () => {
    await accept();
    sent = [];
    const end = (await getFoundingPlace(companyId))!.endsAt;
    await runPlansUpkeep({ now: days(-15, end) });
    expect(sent).toHaveLength(0);
    await runPlansUpkeep({ now: days(-13, end) });
    await runPlansUpkeep({ now: days(-3, end) });
    expect(sent.map((mail) => mail.subject)).toEqual([
      'Your founding offer ends on Tue 10 Aug 2027',
    ]);
    expect(sent[0]?.body).toContain('Nothing is charged');
    await runPlansUpkeep({ now: days(1, end) });
    expect(sent).toHaveLength(1);
    expect(await rolesLeft(days(1, end))).toBe(5);
    expect((await getPool().query('SELECT 1 FROM ledger_transactions')).rowCount).toBe(0);
  });

  it('can be ended by staff once, keeps the place taken, and moves a later pass up', async () => {
    await accept();
    await buyPass(meera, { companyId }, TEAM, { now: NOW });
    await endFounding(companyId, { by: 'staff:1', reason: 'no_replies', now: NOW });
    const [bought, grant] = await listPasses({ companyId });
    expect(grant?.endsAt).toEqual(NOW);
    expect(bought?.endsAt).toEqual(new Date('2027-03-12T18:30:00Z'));
    expect(await rolesLeft()).toBe(20);
    expect(await countPlacesLeft()).toBe(99);
    expect(sent.at(-1)?.subject).toBe('Your founding offer has ended');
    await expect(
      endFounding(companyId, { by: 'staff:1', reason: 'misuse', now: NOW }),
    ).rejects.toThrow('ended already');
    await expect(accept()).resolves.toMatchObject({ created: false });
  });

  it('has nothing to refund', async () => {
    await accept();
    const [grant] = await listPasses({ companyId });
    await expect(askForRefund({ companyId }, grant!.id)).rejects.toThrow('no payment');
    await expect(answerRefund(grant!.id, 'whole', { expectPaise: 0 })).rejects.toThrow();
    expect((await loadPass(grant!.id))?.status).toBe('active');
  });
});

describe('answers within five working days', () => {
  it('counts Monday to Friday, to the end of the fifth day', () => {
    // Wednesday 10 February 2027: Thursday, Friday, Monday, Tuesday, Wednesday.
    expect(replyBy(NOW)).toEqual(new Date('2027-02-17T18:30:00Z'));
    // A Saturday starts counting on Monday.
    expect(replyBy(new Date('2027-02-13T06:30:00Z'))).toEqual(new Date('2027-02-19T18:30:00Z'));
    expect(monthsAfter('2026-08-31', 6)).toBe('2027-02-28');
  });

  it('shows staff what each company has, and starts from nothing', async () => {
    await accept(true);
    expect(await loadReplies([companyId], { now: days(30) })).toEqual(
      new Map([[companyId, { due: 0, inTime: 0, waiting: 0 }]]),
    );
    expect(await listFounding({ now: NOW })).toMatchObject([
      { place: 1, companyName: 'Lantern (fictional)', mayBeNamed: true, endReason: null },
    ]);
  });
});

describe('what was made this month', () => {
  it('names the team’s own roles of this month, and nobody else’s', async () => {
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO roles (company_id, provider, external_id, title, india_fit, description_text,
         apply_url, content_hash, first_seen_at, last_seen_at)
       VALUES ($1, 'kaam', 'a', 'Backend Engineer', 'india', 'Text', 'https://a.example/1',
         repeat('a', 64), $2, $2) RETURNING id`,
      [companyId, NOW],
    );
    await getPool().query(
      `INSERT INTO plan_uses (company_id, feature, reference, used_at)
       VALUES ($1, 'role_post', $2, $3)`,
      [companyId, `role:${rows[0]!.id}`, NOW],
    );
    expect(await listMade({ companyId }, 'role_post', { now: NOW })).toEqual([
      { title: 'Backend Engineer', note: 'Open', href: `/hiring/roles/${rows[0]!.id}` },
    ]);
    expect(await listMade({ companyId }, 'role_post', { now: days(40) })).toEqual([]);
    const other = await makeCompany('Other');
    expect(await listMade({ companyId: other }, 'role_post', { now: NOW })).toEqual([]);
    // Every source is a query that runs.
    for (const key of ['pitch', 'prep', 'practice_answer', 'linkedin_rewrite'] as const) {
      expect(await listMade({ userId: meera }, key, { now: NOW })).toEqual([]);
    }
    for (const key of ['people_invite', 'scorecard_role'] as const) {
      expect(await listMade({ companyId }, key, { now: NOW })).toEqual([]);
    }
  });
});
