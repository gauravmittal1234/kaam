import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import { sqlPool } from '@/lib/db/tx';
import { indiaDate } from '@/lib/india-time';
import { getFunnelView } from '@/modules/funnel';
import { listTracker } from '@/modules/outreach';
import { getAllowance } from '@/modules/plans';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';

let asha: number;
let ravi: number;
let caller: number;
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ id: caller, kind: 'candidate' }) }));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
const { addApplicationAction, findAppliedJobAction, markAppliedAction } = await import('./applied');

const today = indiaDate(new Date());
const typed = {
  title: 'Store Manager',
  company: 'Corner Shop (fictional)',
  link: '',
  site: '',
  on: today,
};
const rows = async (userId = asha) => (await listTracker(userId)).items;

beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  caller = asha;
});
afterAll(() => closeDb());

describe('an application made somewhere else', () => {
  it('is recorded on a job of Rolish, counts for the week and costs no pitch', async () => {
    const company = await addCompany('Lantern (fictional)');
    const job = await addOpenRole({ companyId: company, title: 'Product Manager' });
    const before = await getAllowance({ userId: asha }, 'pitch');
    expect(await markAppliedAction(job, { on: today, site: 'Naukri' })).toEqual({ ok: true });
    expect(await rows()).toMatchObject([{ roleId: job, companyName: 'Lantern (fictional)' }]);
    expect((await getFunnelView(asha)).weeks.at(-1)?.count).toBe(1);
    expect(await getAllowance({ userId: asha }, 'pitch')).toEqual(before);
    expect(await rows(ravi)).toEqual([]);
  });

  it('is recorded for a job that is typed in, also without a profile, once', async () => {
    expect(await addApplicationAction({ ...typed, site: 'Indeed' })).toEqual({ ok: true });
    expect(await addApplicationAction({ ...typed, site: 'Indeed' })).toEqual({ ok: true });
    expect(await rows()).toMatchObject([{ roleTitle: 'Store Manager' }]);
    // The same title at the same company under another link is another job.
    const links = ['https://jobs.example.test/1', 'https://jobs.example.test/2'];
    for (const link of links) await addApplicationAction({ ...typed, link, site: '' });
    expect(await rows()).toHaveLength(3);
  });

  it('is put on the job of Rolish that the link is of', async () => {
    const company = await addCompany('Lantern (fictional)');
    const job = await addOpenRole({ companyId: company, title: 'Product Manager' });
    const { rows: found } = await sqlPool().query<{ apply_url: string }>(
      'SELECT apply_url FROM roles WHERE id = $1',
      [job],
    );
    await addApplicationAction({ ...typed, link: found[0]!.apply_url, site: '' });
    expect(await rows()).toMatchObject([{ roleId: job }]);
    const result = await findAppliedJobAction('product manager lantern');
    expect(result).toMatchObject({ ok: true, jobs: [{ roleId: job }] });
  });

  it('keeps nothing when the day or the job cannot be', async () => {
    const wrong = [
      { ...typed, on: '2099-01-01' },
      { ...typed, on: 'soon' },
      { ...typed, title: '' },
      { ...typed, link: 'javascript:alert(1)' },
    ];
    for (const input of wrong) {
      const result = await addApplicationAction(input);
      expect(result.ok ? '' : result.error).toMatch(
        /^(That day|Enter the day|Add the job|Check the)/,
      );
    }
    expect((await addApplicationAction(null)).ok).toBe(false);
    const { rows: kept } = await sqlPool().query('SELECT id FROM roles');
    expect(kept).toEqual([]);
  });

  it('is never recorded on a job that somebody else added', async () => {
    caller = ravi;
    await addApplicationAction({ ...typed, site: '' });
    const [own] = await rows(ravi);
    caller = asha;
    expect((await markAppliedAction(own!.roleId, { on: today, site: '' })).ok).toBe(false);
    expect(await rows()).toEqual([]);
  });
});
