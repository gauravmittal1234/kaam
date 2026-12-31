import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { putOnHold, setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { expectNoCandidatePay } from '@/test/hiring';
import { backgroundOf } from './background';
import { findForCompany } from './find';
import { markCompanyReviewed } from './verify';

/** The hiring search: people and roles of the caller's own company, and of no other. */

let world: ApplicationWorld;
beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const find = (words: string, who = world.priya) => findForCompany(who.actor, words);

describe('the hiring search', () => {
  it('finds an applicant by the start of any word of their name, whatever its case', async () => {
    for (const words of ['asha', 'SAM', 'asha sam', 'sample  Ash']) {
      expect((await find(words)).applicants, words).toEqual([
        {
          applicationId: world.applicationId,
          name: 'Asha Sample',
          roleTitle: expect.stringContaining('Product Manager'),
          job: null,
        },
      ]);
    }
    for (const words of ['mple', 'a', '', '   ', '%%', '__', 'asha zed']) {
      expect((await find(words)).applicants, words).toEqual([]);
    }
    expectNoCandidatePay(await find('asha'));
  });

  it('finds an applicant by the employer on their resume, and says so', async () => {
    const { rows } = await getPool().query<{ resume_body: string }>(
      'SELECT resume_body FROM applications WHERE id = $1',
      [world.applicationId],
    );
    const { job } = backgroundOf(rows[0]?.resume_body ?? '');
    const employer = job?.company.split(' ')[0] as string;
    for (const words of [employer, `asha ${employer.toLowerCase()}`]) {
      const { applicants } = await find(words);
      expect(applicants, words).toHaveLength(1);
      expect(applicants[0]?.job).toContain(job?.company);
      expectNoCandidatePay(applicants);
    }
    expect((await find(employer, world.zed)).applicants).toEqual([]);
  });

  it('does not take a word elsewhere in the resume for the employer', async () => {
    await getPool().query(
      `UPDATE applications SET resume_body = resume_body || E'\n- Zebracrossing'`,
    );
    expect((await find('zebracrossing')).applicants).toEqual([]);
  });

  it('finds the company’s roles by their title', async () => {
    const { roles } = await find('product man');
    expect(roles.length).toBeGreaterThan(0);
    expect(roles.every((role) => /product man/i.test(role.title))).toBe(true);
  });

  it('finds a role by its place, and says which', async () => {
    await getPool().query(`UPDATE role_locations SET name = 'Dubai, United Arab Emirates'
      WHERE role_id = (SELECT role_id FROM applications LIMIT 1)`);
    const { roles } = await find('dubai');
    expect(roles.map(({ place }) => place)).toEqual(['Dubai, United Arab Emirates']);
    // Its title and its place together, and no place where the title alone says it.
    expect((await find('product dub')).roles).toHaveLength(1);
    expect((await find('product')).roles.every(({ place }) => place === null)).toBe(true);
  });

  it('finds a colleague by name, without an address, and not the person themself', async () => {
    expect((await find('ravi')).colleagues).toEqual([
      { name: expect.stringMatching(/^Ravi/), jobTitle: expect.anything() },
    ]);
    expect((await find('priya')).colleagues).toEqual([]);
  });

  it('never finds another company’s applicants or roles', async () => {
    expect(await find('asha', world.zed)).toEqual({ applicants: [], roles: [], colleagues: [] });
    expect(await find('product', world.zed)).toEqual({ applicants: [], roles: [], colleagues: [] });
    expect((await find('priya', world.zed)).colleagues).toEqual([]);
  });

  it('never finds a job a candidate added for themself', async () => {
    const before = (await find('product')).roles.length;
    await getPool().query(
      `UPDATE roles SET india_fit = 'elsewhere', provider = 'added', owner_user_id = $1 WHERE company_id = $2`,
      [world.asha, world.priya.companyId],
    );
    expect(before).toBeGreaterThan(0);
    expect((await find('product')).roles).toEqual([]);
  });

  it('finds nobody while the company is on hold or not reviewed', async () => {
    await getPool().query('UPDATE companies SET created_by_user_id = $1 WHERE id = $2', [
      world.priya.user.id,
      world.priya.companyId,
    ]);
    await markCompanyReviewed(world.priya.companyId, false);
    expect((await find('asha')).applicants).toEqual([]);
    await putOnHold(world.priya);
    await expect(find('asha')).rejects.toThrow('on hold');
  });
});
