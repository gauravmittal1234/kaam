import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import { countInsidersAt, getInsider, listInsiders } from './browse';
import { holdSlot } from './booking';
import {
  addCompany,
  addInsider,
  book,
  hours,
  makeInsiderWorld,
  NOW,
  rejection,
  SLOT,
  type InsiderWorld,
} from './testing';

let w: InsiderWorld;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const ids = async (viewer: number, filters: object = {}, now = NOW) =>
  (await listInsiders(viewer, filters, { now })).insiders.map((item) => item.insiderId);
/** Everything a viewer can try: the list, the count, the page and a booking. */
async function expectHidden(viewer: number): Promise<void> {
  expect(await ids(viewer)).toEqual([]);
  expect(await countInsidersAt(viewer, w.companyId, { now: NOW })).toBe(0);
  expect(await getInsider(viewer, w.insiderId, { now: NOW })).toBeNull();
  const booking = holdSlot(
    viewer,
    { insiderId: w.insiderId, minutes: 20, startsAt: SLOT.toISOString(), note: '' },
    { now: NOW },
  );
  expect((await rejection(booking)).code).toBe('not_found');
}

describe('what a candidate sees of an insider', () => {
  it('is a first name, a role and a company, and nothing that names the person', async () => {
    const { insiders } = await listInsiders(w.asha, {}, { now: NOW });
    expect(insiders[0]).toMatchObject({
      firstName: 'Ira',
      roleTitle: 'Engineering Manager',
      companyName: 'Tidewater Pay (fictional)',
      nextFree: new Date('2026-12-28T12:30:00Z'),
      timesMinutes: 20,
    });
    // One time a day, so that a person can pick a day from the list.
    const days = insiders[0]!.times.map((time) => time.toISOString().slice(0, 10));
    expect(insiders[0]!.times[0]).toEqual(insiders[0]!.nextFree);
    expect(new Set(days).size).toBe(days.length);
    expect(days.length).toBeLessThanOrEqual(3);
    const all = JSON.stringify([insiders, await getInsider(w.asha, w.insiderId, { now: NOW })]);
    expect(all).not.toMatch(/ira@|ira\.w|userId|hash/i);
  });

  it('includes free times for each length on the insider’s own page', async () => {
    const detail = await getInsider(w.asha, w.insiderId, { now: NOW });
    expect(detail?.slots[20]?.[0]).toBe('2026-12-28T12:30:00.000Z');
    expect(detail?.slots[45]?.length).toBeGreaterThan(0);
    await book(w, w.asha);
    const after = await getInsider(w.ben, w.insiderId, { now: NOW });
    expect(after?.slots[20]).not.toContain(SLOT.toISOString());
  });
});

describe('the insider’s employer must not learn of it', () => {
  it('hides them from another insider at the same company, even once a check has lapsed', async () => {
    const { userId: dev } = await addInsider('dev', 'dev@tidewater.example');
    await expectHidden(dev);
    await getPool().query(
      `UPDATE insider_profiles SET work_email_checked_at = '2026-01-01' WHERE user_id = $1`,
      [dev],
    );
    await expectHidden(dev);
  });

  it('hides them from someone who signs in with an address of that company', async () => {
    const boss = await createTestUser('boss');
    await getPool().query('UPDATE users SET email = $2 WHERE id = $1', [
      boss,
      'boss@eu.tidewater.example',
    ]);
    await expectHidden(boss);
  });

  it('hides them from someone whose own profile says they work there now', async () => {
    const colleague = await createTestUser('colleague');
    const job = (isCurrent: boolean) =>
      saveProfile(
        colleague,
        {
          fullName: 'Colleague Example',
          headline: null,
          location: null,
          summary: null,
          experience: [
            {
              company: 'Tidewater Pay Pvt Ltd',
              title: 'Analyst',
              location: null,
              startYear: 2020,
              startMonth: 1,
              isCurrent,
              ...(isCurrent ? {} : { endYear: 2022, endMonth: 1 }),
              highlights: [],
            },
          ],
          education: [],
          skills: [],
        } as never,
        {},
      );
    await job(true);
    await expectHidden(colleague);
    // Someone who has left may see them.
    await job(false);
    expect(await ids(colleague)).toEqual([w.insiderId]);
  });

  it('never shows an insider to themself', async () => {
    expect(await ids(w.ira)).toEqual([]);
    expect(await getInsider(w.ira, w.insiderId, { now: NOW })).toBeNull();
  });
});

describe('filters', () => {
  it('narrow by company, topic, language and length, and ignore nonsense', async () => {
    const quill = await addCompany('Quillstack', 'quillstack');
    const other = await addInsider('omar', 'omar@quillstack.example', {
      profile: { firstName: 'Omar', topics: ['career'], languages: ['ta'], sessionMinutes: [45] },
    });
    expect((await ids(w.asha)).sort()).toEqual([w.insiderId, other.insiderId].sort());
    expect(await ids(w.asha, { companyId: String(quill) })).toEqual([other.insiderId]);
    expect(await ids(w.asha, { topic: 'team' })).toEqual([w.insiderId]);
    expect(await ids(w.asha, { language: 'ta' })).toEqual([other.insiderId]);
    expect(await ids(w.asha, { minutes: '20' })).toEqual([w.insiderId]);
    expect(await ids(w.asha, { topic: `'; DROP TABLE users`, companyId: '-1' })).toHaveLength(2);
    expect(
      (await listInsiders(w.asha, {}, { now: NOW })).companies.map((company) => company.id).sort(),
    ).toEqual([w.companyId, quill].sort());
  });

  it('can show only companies with a match or a pitch of the candidate’s own', async () => {
    expect(await ids(w.asha, { mine: '1' })).toEqual([]);
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO roles (company_id, provider, external_id, title, india_fit, description_text,
                          apply_url, content_hash, first_seen_at, last_seen_at)
       VALUES ($1, 'manual', 'x1', 'Product Manager', 'india', 'A role',
               'https://tidewater.example/r', repeat('a', 64), now(), now()) RETURNING id`,
      [w.companyId],
    );
    await getPool().query(
      `INSERT INTO role_matches (user_id, role_id, score, rank_score, is_outside_preferences, reasons, computed_at)
       VALUES ($1, $2, 80, 80, false, '[]', now())`,
      [w.asha, rows[0]!.id],
    );
    expect(await ids(w.asha, { mine: '1' })).toEqual([w.insiderId]);
    expect(await ids(w.ben, { mine: '1' })).toEqual([]);
    const { insiders } = await listInsiders(w.asha, {}, { now: NOW });
    expect(insiders[0]?.isAtYourCompany).toBe(true);
  });
});

it('a suspended insider is gone', async () => {
  await getPool().query('UPDATE insider_profiles SET suspended_at = now()');
  await expectHidden(w.asha);
  expect(await ids(w.asha, {}, hours(1))).toEqual([]);
});
