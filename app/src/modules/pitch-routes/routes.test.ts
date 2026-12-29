import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany, upsertSampleCompany } from '@/modules/companies';
import { postRole } from '@/modules/hiring/roles';
import { addDoNotContact, startPitch } from '@/modules/pitch';
import { importManualRoles } from '@/modules/roles';
import { resetPorts } from '@/ports/registry';
import { addVerifiedHiringUser } from '@/test/hiring';
import { CAREERS, PRIYA } from '@/test/outreach';
import {
  addCandidate,
  draftedPitch,
  POSTING,
  setUpPitchWorld,
  type PitchWorld,
} from '@/test/pitch';
import { getPitchRoute, listPitchRoutes, startableFirst, routeText } from './index';

const NOW = new Date('2026-12-29T06:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
let world: PitchWorld;

beforeEach(async () => {
  world = await setUpPitchWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const routeOf = async (roleId = world.roleId, userId = world.asha) =>
  (await getPitchRoute(userId, roleId, { now: NOW }))!;

/** A page of the company's site was read before, for anybody's pitch. */
const readSite = (emails: string[]) =>
  getPool().query(
    `INSERT INTO company_research_pages (company_id, url, kind, text, contact_emails, fetched_at)
     VALUES ($1, 'https://tidewater.example/careers', 'careers', 'Write to us', $2, now())`,
    [world.companyId, emails],
  );

/** Somebody's email reached this address. */
async function reached(userId: number, pitchId: number, email: string, daysAgo: number) {
  const at = new Date(NOW.getTime() - daysAgo * DAY);
  await getPool().query(
    `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
       approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
     VALUES ($1, $2, 'first', 0, 'sent', $3, 's', 'b', $4, repeat('a', 64), $4, 'm', 't')`,
    [pitchId, userId, email, at],
  );
}

describe('how a pitch can go out, before it is written', () => {
  it('says there is no address while none is known, and gives the page of the job', async () => {
    const route = await routeOf();
    expect(route).toMatchObject({
      kind: 'none',
      isOpen: false,
      to: null,
      applyUrl: 'https://jobs.tidewater.example/spm-checkout',
    });
    expect(routeText(route)).toBe('Apply on their site');
    // Nothing was looked up to answer.
    expect(world.web.calls).toHaveLength(0);
  });

  it('knows the careers inbox from pages that were read before', async () => {
    await readSite(['press@tidewater.example', CAREERS]);
    const route = await routeOf();
    expect(route).toMatchObject({
      kind: 'inbox',
      isOpen: true,
      to: { name: null, email: CAREERS },
    });
    expect(routeText(route)).toBe('Goes to their careers inbox');
  });

  it('is not closed by another candidate, and says the day for the one who wrote', async () => {
    await readSite([CAREERS]);
    const ravi = await addCandidate('ravi');
    await importManualRoles(world.companyId, [
      fakeFeedRole({ externalId: 'two', title: 'Product Lead, Pricing' }),
    ]);
    const { rows } = await getPool().query<{ id: number }>('SELECT max(id) AS id FROM roles');
    const pitchId = await draftedPitch(world, ravi);
    await reached(ravi, pitchId, CAREERS, 1);
    expect((await routeOf()).isOpen).toBe(true);
    const theirs = await routeOf(rows[0]!.id, ravi);
    expect(theirs).toMatchObject({ kind: 'inbox', isOpen: false });
    expect(theirs.opensOn).toEqual(new Date(NOW.getTime() + 6 * DAY));
    expect(theirs.reason).toContain('You wrote to careers@');
    expect(routeText(theirs)).toBe('Email can go from 4 Jan');
    // Its own pitch never stands in its own way.
    expect((await routeOf(world.roleId, ravi)).isOpen).toBe(true);
  });

  it('reads a person the job post names, and holds them to one a week from anybody', async () => {
    await getPool().query('UPDATE roles SET description_text = $1', [
      `${POSTING}\nHiring manager: Priya Example, ${PRIYA}`,
    ]);
    const open = await routeOf();
    expect(open).toMatchObject({ kind: 'person', to: { name: 'Priya Example', email: PRIYA } });
    expect(routeText(open)).toBe('Goes to Priya Example');
    const ravi = await addCandidate('ravi');
    await reached(ravi, await draftedPitch(world, ravi), PRIYA, 2);
    expect(await routeOf()).toMatchObject({ isOpen: false, opensOn: expect.any(Date) });
  });

  it('uses people who were found there before, without looking again', async () => {
    await getPool().query(
      `INSERT INTO company_people (company_id, department, full_name, position, email, provenance,
         is_verified, confidence, found_at)
       VALUES ($1, 'hr', 'Ravi Example', 'Talent Acquisition Partner', $2, 'web', true, 'high', $3)`,
      [world.companyId, 'ravi@tidewater.example', NOW],
    );
    expect(await routeOf()).toMatchObject({ kind: 'person', to: { name: 'Ravi Example' } });
    expect(world.finder.searches).toHaveLength(0);
  });

  it('leaves out an address that asked not to be written to', async () => {
    await readSite([CAREERS]);
    await addDoNotContact({ kind: 'domain', value: 'tidewater.example', reason: 'asked' });
    expect((await routeOf()).kind).toBe('none');
  });

  it('is applying on Rolish for a job posted here, and closed while the company is on hold', async () => {
    const priya = await addVerifiedHiringUser('priya.h', 'priya.hiring@tidewater.example');
    const { roleId } = await postRole(priya.actor, {
      title: 'Senior Product Manager, Payments Checkout',
      workMode: 'onsite',
      location: 'Bengaluru',
      description: POSTING,
      skills: ['Payments'],
      experienceMinYears: null,
      experienceMaxYears: null,
      payMinInr: null,
      payMaxInr: null,
      applyMethod: 'kaam',
      applyLink: null,
    });
    const route = await routeOf(roleId);
    expect(route).toMatchObject({ kind: 'rolish', isOpen: true, applyUrl: null });
    expect(routeText(route)).toBe('Apply on Rolish');
    await holdCompany(world.companyId, { reason: 'misuse', by: 'staff:100' });
    expect((await routeOf(roleId)).kind).toBe('closed');
  });

  it('answers for a list with as many queries as for one, and puts what cannot be started last', async () => {
    await readSite([CAREERS]);
    const { id: other } = await upsertSampleCompany({
      name: 'Harbourline (fictional)',
      websiteDomain: 'harbourline.example',
      industry: null,
      fundingStage: null,
      sizeBand: null,
      hqLocation: null,
      hasIndiaPresence: null,
      sources: {},
    });
    await importManualRoles(
      other,
      Array.from({ length: 12 }, (_, n) =>
        fakeFeedRole({ externalId: `h${n}`, title: `Product Manager ${n}` }),
      ),
    );
    const { rows } = await getPool().query<{ id: number }>('SELECT id FROM roles ORDER BY id DESC');
    const jobs = rows.map(({ id }) => ({ roleId: id }));
    const pool = getPool();
    const count = async (work: () => Promise<unknown>) => {
      const query = pool.query.bind(pool);
      let asked = 0;
      pool.query = ((...args: Parameters<typeof query>) => {
        asked += 1;
        return query(...args);
      }) as typeof pool.query;
      try {
        await work();
      } finally {
        pool.query = query;
      }
      return asked;
    };
    const one = await count(() => listPitchRoutes(world.asha, [world.roleId], { now: NOW }));
    const all = await count(() =>
      listPitchRoutes(
        world.asha,
        jobs.map((job) => job.roleId),
        { now: NOW },
      ),
    );
    expect(one).toBeGreaterThan(0);
    expect(all).toBe(one);
    // A known address does not put a job before a better one with none yet.
    const sorted = await startableFirst(world.asha, jobs, { now: NOW });
    expect(sorted.jobs).toEqual(jobs);
    expect(sorted.routes.get(jobs[0]!.roleId)?.kind).toBe('none');
    // One nothing can be started for goes last, however well it fits.
    const best = [{ roleId: world.roleId }, ...jobs.filter((job) => job.roleId !== world.roleId)];
    await holdCompany(world.companyId, { reason: 'misuse', by: 'staff:100' });
    const { jobs: after } = await startableFirst(world.asha, best, { now: NOW });
    expect(after.at(-1)).toEqual({ roleId: world.roleId });
    expect(after.slice(0, -1)).toEqual(best.slice(1));
  });

  it('does not answer for a job another candidate added for themselves', async () => {
    const ravi = await addCandidate('ravi');
    await getPool().query(
      `UPDATE roles SET owner_user_id = $1, provider = 'added', india_fit = 'elsewhere' WHERE id = $2`,
      [ravi, world.roleId],
    );
    expect(await getPitchRoute(world.asha, world.roleId)).toBeNull();
    await expect(startPitch(world.asha, world.roleId)).rejects.toMatchObject({ code: 'not_found' });
  });
});
