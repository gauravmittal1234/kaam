import { beforeEach, describe, expect, it } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { FakeWebResearch } from '@/adapters/fakes/fake-web-research';
import { getPool } from '@/lib/db';
import { findCompaniesByName, HOLD_REASONS, holdCompany } from '@/modules/companies';
import { listMatches, recomputeMatchesForUser } from '@/modules/matching';
import { startPitch } from '@/modules/pitch';
import { getRole, listMatchableRoles } from '@/modules/roles';
import { LlmError } from '@/ports/llm';
import { overridePorts } from '@/ports/registry';
import { addCandidate, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { addJob, readJob, removeJob } from '.';
import { JOB_READS_PER_DAY } from './types';

const POST = `Product Designer at Harbour Money
Location: Pune, India
Salary: ₹18-25 LPA
Design the flows that shops use to take card payments, from research to launch.`;
const SAID = {
  isJob: true,
  titles: ['Product Designer'],
  company: 'Harbour Money',
  places: ['Pune, India'],
  workMode: 'unstated',
  jobType: 'unstated',
  pay: '₹18-25 LPA',
};
const JOB = {
  title: 'Product Designer',
  company: 'Harbour Money',
  website: 'https://www.harbour.example/about',
  places: 'Pune, India',
  workMode: 'office',
  jobType: 'full_time',
  pay: '18 to 25 LPA',
  description: POST,
  link: '',
};

let world: PitchWorld;
let llm: FakeLlm;
let feed: FakeJobFeed;
let web: FakeWebResearch;
const reads = () => llm.requests.filter((call) => call.task === 'jobs.read_posting').length;

beforeEach(async () => {
  world = await setUpPitchWorld();
  ({ llm, web } = world);
  feed = new FakeJobFeed();
  overridePorts({ jobFeed: feed });
  llm.answer('jobs.read_posting', () => SAID);
});

describe('reading', () => {
  it('reads pasted text with one call and keeps only what the text says', async () => {
    llm.answer('jobs.read_posting', () => ({
      ...SAID,
      company: 'Harbour Money Private Limited',
      places: ['Pune, India', 'Mumbai'],
    }));
    const read = await readJob(world.asha, { text: POST });
    expect(read).toMatchObject({
      kind: 'draft',
      draft: { title: 'Product Designer', company: '', places: 'Pune, India', pay: '₹18-25 LPA' },
      cautions: [],
      closedLine: null,
    });
    expect(reads()).toBe(1);
  });

  it('reads a known board through its feed, without AI', async () => {
    feed.set({ provider: 'greenhouse', boardToken: 'harbour' }, [
      fakeFeedRole({
        externalId: '4012345',
        title: 'Staff Designer',
        applyUrl: 'https://boards.greenhouse.io/harbour/jobs/4012345',
        pay: { min: 4_500_000, max: 6_000_000, currency: 'INR', interval: 'year' },
      }),
    ]);
    const read = await readJob(world.asha, {
      text: 'https://boards.greenhouse.io/harbour/jobs/4012345',
    });
    expect(read).toMatchObject({
      kind: 'draft',
      draft: { title: 'Staff Designer', company: 'Harbour', pay: '₹45 to 60 lakh a year' },
      notes: ['We took the company name from the link. Check it.'],
    });
    expect(
      await readJob(world.asha, { text: 'https://boards.greenhouse.io/harbour/jobs/999' }),
    ).toMatchObject({ kind: 'need_text', message: expect.stringContaining('no longer') });
    expect(await readJob(world.asha, { text: 'boards.greenhouse.io/harbour' })).toMatchObject({
      kind: 'several',
      jobs: [{ title: 'Staff Designer' }],
    });
    expect(reads()).toBe(0);
  });

  it('never opens LinkedIn or Naukri, and asks for the text', async () => {
    for (const text of ['https://www.linkedin.com/jobs/view/1', 'https://www.naukri.com/x']) {
      expect(await readJob(world.asha, { text })).toMatchObject({
        kind: 'need_text',
        link: text,
        message: expect.stringContaining('paste it here'),
      });
    }
    expect(web.calls).toEqual([]);
  });

  it('refuses a private address before anything is opened', async () => {
    await expect(readJob(world.asha, { text: 'http://169.254.169.254/latest' })).rejects.toThrow(
      'not a public web page',
    );
    expect(web.calls).toEqual([]);
  });

  it('reads another page once on its own site, and says when it may not', async () => {
    const url = 'https://harbour.example/jobs/designer';
    web.set(url, {
      title: 'Product Designer',
      text: `${POST}\n${'We build for shops. '.repeat(15)}`,
    });
    expect(await readJob(world.asha, { text: url })).toMatchObject({
      kind: 'draft',
      draft: { company: 'Harbour Money', website: 'harbour.example', link: url },
    });
    web.fail(url, 'blocked_by_robots');
    expect(await readJob(world.asha, { text: url })).toMatchObject({
      kind: 'need_text',
      link: url,
    });
    web.set(url, { text: 'Loading' });
    expect(await readJob(world.asha, { text: url })).toMatchObject({ kind: 'need_text' });
  });

  it('opens the job that is already in the matches', async () => {
    expect(
      await readJob(world.asha, { text: 'https://jobs.tidewater.example/spm-checkout' }),
    ).toEqual({ kind: 'known', roleId: world.roleId });
  });

  it('names several jobs, and says when there is none', async () => {
    const text = `${POST}\nAlso open: Data Analyst`;
    llm.answer('jobs.read_posting', () => ({
      ...SAID,
      titles: ['Product Designer', 'Data Analyst', 'Chief Pilot'],
    }));
    expect(await readJob(world.asha, { text })).toMatchObject({
      kind: 'several',
      jobs: [{ title: 'Product Designer' }, { title: 'Data Analyst' }],
    });
    llm.answer('jobs.read_posting', () => ({ ...SAID, isJob: false, titles: [] }));
    expect(await readJob(world.asha, { text })).toMatchObject({ kind: 'need_text' });
  });

  it('leaves the form to the candidate when the AI is down or the day’s limit is used', async () => {
    llm.answer('jobs.read_posting', () => {
      throw new LlmError('over_budget', 'x');
    });
    const read = await readJob(world.asha, { text: POST });
    expect(read).toMatchObject({ kind: 'draft', draft: { title: '', description: POST } });
    for (let i = 1; i < JOB_READS_PER_DAY; i += 1) await readJob(world.asha, { text: POST });
    const before = reads();
    expect(await readJob(world.asha, { text: POST })).toMatchObject({
      kind: 'draft',
      notes: [expect.stringContaining('which is the limit')],
    });
    expect(reads()).toBe(before);
    await expect(readJob(world.asha, { text: 'https://harbour.example/jobs/1' })).rejects.toThrow(
      'which is the limit',
    );
  });

  it('names a scam sign and a closed job, and cuts a very long text aloud', async () => {
    const read = await readJob(world.asha, {
      text: `${POST}\nRegistration fee ₹500 to apply.\nThis job is no longer available.\n${'word '.repeat(9000)}`,
    });
    expect(read).toMatchObject({
      kind: 'draft',
      cautions: [{ kind: 'money', quote: 'Registration fee ₹500 to apply.' }],
      closedLine: 'This job is no longer available.',
      notes: [expect.stringContaining('very long')],
    });
  });
});

describe('adding', () => {
  it('makes a job only its owner sees, matched at once, and keeps it through a recompute', async () => {
    const ben = await addCandidate('ben');
    const { roleId, isNew } = await addJob(world.asha, JOB);
    expect(isNew).toBe(true);
    const role = await getRole(roleId, world.asha);
    expect(role).toMatchObject({
      title: 'Product Designer',
      companyName: 'Harbour Money',
      isPrivate: true,
      isDirect: false,
      indiaFit: 'india',
      pay: { min: 1_800_000, max: 2_500_000, interval: 'year' },
    });
    expect(await getRole(roleId, ben)).toBeNull();
    expect(await getRole(roleId)).toBeNull();
    expect((await listMatchableRoles(0, 500)).map((item) => item.id)).not.toContain(roleId);
    expect(await findCompaniesByName('Harbour Money')).toEqual([]);

    for (const userId of [world.asha, ben]) await recomputeMatchesForUser(userId);
    const saved = await listMatches(world.asha, { view: 'saved' });
    expect(saved.items).toMatchObject([
      { roleId, isAddedByYou: true, isCompanyReviewed: true, cities: ['Pune'] },
    ]);
    const bens = await getPool().query(
      'SELECT 1 FROM role_matches WHERE user_id = $1 AND role_id = $2',
      [ben, roleId],
    );
    expect(bens.rowCount).toBe(0);
    await expect(startPitch(ben, roleId)).rejects.toThrow('not in your matches');
  });

  it('keeps two people’s copies of one job apart', async () => {
    const ben = await addCandidate('ben');
    const a = await addJob(world.asha, JOB);
    const b = await addJob(ben, JOB);
    expect(b.roleId).not.toBe(a.roleId);
    const { rows } = await getPool().query(
      'SELECT count(*)::int AS n FROM companies WHERE is_private',
    );
    expect(rows[0].n).toBe(2);
  });

  it('brings the same job up to date, and brings a removed one back', async () => {
    const link = 'https://harbour.example/jobs/designer';
    const first = await addJob(world.asha, { ...JOB, link });
    await removeJob(world.asha, first.roleId);
    expect((await listMatches(world.asha, { view: 'saved' })).items).toEqual([]);
    const again = await addJob(world.asha, { ...JOB, link, description: `${POST}\nMore.` });
    expect(again).toEqual({ roleId: first.roleId, isNew: false });
    expect((await getRole(first.roleId, world.asha))?.isOpen).toBe(true);
    const other = await addJob(world.asha, { ...JOB, link, title: 'Data Analyst' });
    expect(other.roleId).not.toBe(first.roleId);
  });

  it('starts a pitch from it, after which it cannot be removed', async () => {
    const { roleId } = await addJob(world.asha, JOB);
    await expect(startPitch(world.asha, roleId)).resolves.toMatchObject({ created: true });
    await expect(removeJob(world.asha, roleId)).rejects.toThrow('You have a pitch');
    const ben = await addCandidate('ben');
    await expect(removeJob(ben, roleId)).rejects.toThrow('not found');
  });

  it('uses the company on Rolish, and its hold, however it is named', async () => {
    const { roleId } = await addJob(world.asha, { ...JOB, website: 'tidewater.example' });
    expect((await getRole(roleId, world.asha))?.companyId).toBe(world.companyId);
    await holdCompany(world.companyId, { reason: HOLD_REASONS[0], by: 'staff' });
    const held = await addJob(world.asha, {
      ...JOB,
      title: 'Another',
      company: 'Tidewater Pay (fictional)',
      website: 'other.example',
    });
    await expect(startPitch(world.asha, held.roleId)).rejects.toThrow();
  });

  it('checks what was typed', async () => {
    await expect(addJob(world.asha, { ...JOB, pay: 'good' })).rejects.toThrow(
      'could not read the pay',
    );
    await expect(addJob(world.asha, { ...JOB, website: 'linkedin.com' })).rejects.toThrow(
      'own website',
    );
    await expect(addJob(world.asha, { ...JOB, link: 'http://10.0.0.1/' })).rejects.toThrow(
      'Check the link',
    );
    await expect(addJob(world.asha, { ...JOB, title: '' })).rejects.toThrow('Add the job title');
  });
});
