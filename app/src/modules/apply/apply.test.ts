import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { setMatchState } from '@/modules/matching';
import { undoApplied } from '@/modules/outreach';
import { listPitches } from '@/modules/pitch';
import { getOwnPay, getPreferences } from '@/modules/profile';
import { addJob, removeJob } from '@/modules/reach';
import { getResumeSource, jobKeys, getResumeSettings, saveResumeSettings } from '@/modules/resumes';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { addCandidate, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import {
  addPost,
  getAnswersForm,
  getApplyLink,
  getReady,
  getReadyList,
  getRunsLeft,
  keepMailJobs,
  listFormAnswers,
  makeNote,
  makeReadyFile,
  noteNotApplied,
  noteOpened,
  prepareJob,
  removeSite,
  saveAnswersForm,
  saveSite,
  saveWords,
  sayApplied,
  takeReceipt,
  undoReceipt,
} from './index';
import { FINDS_PER_DAY, RUNS_PER_DAY } from './types';
import { NOTE_TASK, READY_TASK } from './write';

const NOW = new Date('2026-12-30T07:00:00Z');
const at = { now: NOW };
let world: PitchWorld;
let me: number;
let llm: FakeLlm;

beforeEach(async () => {
  world = await setUpPitchWorld();
  me = world.asha;
  llm = getPorts().llm as FakeLlm;
  llm.requests.length = 0;
  llm.answer(READY_TASK, () => fixtures[READY_TASK]);
  llm.answer(NOTE_TASK, () => fixtures[NOTE_TASK]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(() => closeDb());

const NAUKRI = {
  title: 'Growth Manager',
  company: 'Paperboat Money',
  place: 'Pune',
  url: 'https://www.naukri.com/job-listings-growth-manager-paperboat-money-pune-301226500124?sid=P',
};
const row = async (roleId: number, user = me) =>
  (await getReadyList(user, at)).rows.find((one) => one.roleId === roleId);

describe('the list', () => {
  it('has an open job that fits, where it is applied for and why it fits', async () => {
    expect(await row(world.roleId)).toMatchObject({
      title: 'Senior Product Manager, Checkout',
      where: 'Company’s page',
      state: 'get',
      place: expect.any(String),
      why: expect.stringMatching(/\w/),
    });
  });

  it('leaves out what was dismissed, and what was applied for goes to Applied', async () => {
    const { pitchId } = await sayApplied(me, world.roleId, at);
    const list = await getReadyList(me, at);
    expect(list.appliedToday).toBe(1);
    expect(list.rows).toMatchObject([{ state: 'applied', appliedOn: '2026-12-30', pitchId }]);
    expect((await listPitches(me))[0]).toMatchObject({ applied: { on: '2026-12-30' } });
    await undoApplied(me, pitchId, at);
    expect(await row(world.roleId)).toMatchObject({ state: 'get' });
    await setMatchState(me, world.roleId, 'dismissed');
    expect(await row(world.roleId)).toBeUndefined();
  });

  it('is one person’s own', async () => {
    const ravi = await addCandidate('ravi');
    const { roleId } = await addJob(me, {
      title: 'Growth Manager',
      company: 'Paperboat Money',
      description: 'Own growth for a money app, from the first visit to the first transfer.',
      link: NAUKRI.url,
    });
    await prepareJob(me, roleId, at);
    expect(await row(roleId, ravi)).toBeUndefined();
    await expect(prepareJob(ravi, roleId, at)).rejects.toMatchObject({ code: 'not_found' });
    await expect(sayApplied(ravi, roleId, at)).rejects.toMatchObject({ code: 'not_found' });
    await expect(noteOpened(ravi, roleId)).rejects.toMatchObject({ code: 'not_found' });
    await expect(addPost(ravi, roleId, 'x'.repeat(60))).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await makeReadyFile(ravi, roleId, 'pdf')).toBeNull();
    expect(await getReady(ravi, roleId)).toBeNull();
    expect(await getApplyLink(ravi, roleId)).toBeNull();
  });
});

describe('getting a job ready', () => {
  it('puts the person’s own facts in order for the post, and nothing else', async () => {
    const source = (await getResumeSource(me))!;
    expect(await prepareJob(me, world.roleId, at)).toEqual({ madeBy: 'ai' });
    const ready = (await getReady(me, world.roleId))!;
    expect(JSON.stringify(ready)).not.toMatch(/300%|45%|Kubernetes|national|No such/);
    // The line with the lie keeps its own words, and still moves up.
    expect(ready.resume.experience[0]!.highlights).toEqual([
      source.experience[0]!.highlights[1],
      'Checkout drop-off fell from 31% to 22% in two quarters.',
    ]);
    expect(ready.resume.skills).toEqual(['Pricing', 'SQL', 'Payments']);
    expect(ready.why).toMatch(/31% to 22%/);
    expect(ready.changes.map(({ where }) => where)).toEqual([
      'Summary',
      'Lantern Labs (fictional)',
      'Paperboat Systems (fictional)',
      'Skills, first ones',
    ]);
    expect(ready).toMatchObject({ isOld: false, isOpened: false, note: '' });
    expect(await row(world.roleId)).toMatchObject({ state: 'ready' });
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]).toMatchObject({ quality: 'fast' });
  });

  it('keeps what they hide off the resume, and says when the profile has changed', async () => {
    const source = (await getResumeSource(me))!;
    await prepareJob(me, world.roleId, at);
    const settings = await getResumeSettings(me);
    await saveResumeSettings(me, {
      ...settings,
      hiddenJobs: [jobKeys(source.experience)[1]!.key],
    });
    expect((await getReady(me, world.roleId))!.isOld).toBe(true);
    await prepareJob(me, world.roleId, at);
    const ready = (await getReady(me, world.roleId))!;
    expect(ready.isOld).toBe(false);
    expect(ready.resume.experience.map(({ company }) => company)).toEqual([
      'Lantern Labs (fictional)',
    ]);
  });

  it('works with their own words when the AI fails, is off, or has had its day', async () => {
    llm.answer(READY_TASK, () => {
      throw new LlmError('unavailable', 'down');
    });
    expect(await prepareJob(me, world.roleId, at)).toEqual({ madeBy: 'own' });
    const ready = (await getReady(me, world.roleId))!;
    expect(ready.changes).toEqual([]);
    expect(ready.why).toMatch(/Lantern Labs/);

    llm.answer(READY_TASK, () => fixtures[READY_TASK]);
    const left = await getRunsLeft(me, NOW);
    await Promise.all(Array.from({ length: left + 2 }, () => prepareJob(me, world.roleId, at)));
    expect(await getRunsLeft(me, NOW)).toBe(0);
    expect(llm.requests).toHaveLength(RUNS_PER_DAY);
    expect(await prepareJob(me, world.roleId, at)).toEqual({ madeBy: 'own' });

    vi.stubEnv('LLM_ADAPTER', 'off');
    resetConfig();
    const tomorrow = { now: new Date(NOW.getTime() + 86_400_000) };
    expect(await prepareJob(me, world.roleId, tomorrow)).toEqual({ madeBy: 'own' });
  });

  it('writes a cover note only when asked, without what is not true, and keeps edits', async () => {
    await expect(makeNote(me, world.roleId, at)).rejects.toMatchObject({ code: 'conflict' });
    await prepareJob(me, world.roleId, at);
    const { note } = await makeNote(me, world.roleId, at);
    expect(note).toMatch(/^Hello,\n\n[\s\S]*Regards,\nAsha Sample$/);
    expect(note).not.toMatch(/team of 90/);
    await saveWords(me, world.roleId, { why: 'Because I like it.' });
    expect(await getReady(me, world.roleId)).toMatchObject({ why: 'Because I like it.', note });
    await expect(saveWords(me, world.roleId, { why: 'x'.repeat(1001) })).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('gives the resume as a file named after the company', async () => {
    expect(await makeReadyFile(me, world.roleId, 'txt')).toBeNull();
    await prepareJob(me, world.roleId, at);
    const file = (await makeReadyFile(me, world.roleId, 'txt'))!;
    expect(file.name).toBe('Asha Sample - Tidewater Pay (fictional) - Resume.txt');
    expect(new TextDecoder().decode(file.bytes)).toContain('drop-off fell from 31% to 22%');
    for (const kind of ['pdf', 'docx'] as const) {
      expect((await makeReadyFile(me, world.roleId, kind))!.bytes.length).toBeGreaterThan(1000);
    }
  });

  it('asks about a job that was opened until it is answered', async () => {
    await prepareJob(me, world.roleId, at);
    await noteOpened(me, world.roleId, NOW);
    expect(await row(world.roleId)).toMatchObject({ isOpened: true });
    await noteNotApplied(me, world.roleId);
    expect(await row(world.roleId)).toMatchObject({ isOpened: false, state: 'ready' });
  });
});

describe('the answers', () => {
  it('are kept once, and the least pay they accept is neither shown nor changed', async () => {
    const before = await listFormAnswers(me);
    const value = (list: typeof before, label: string) =>
      list.find((one) => one.label === label)?.value;
    expect(value(before, 'Expected pay a year')).toBeNull();
    expect(JSON.stringify(before)).not.toMatch(/42 lakh/);
    await saveAnswersForm(me, {
      noticePeriodDays: 30,
      currentPayInr: 3_700_000,
      expectedPayInr: 5_000_000,
      workPermission: 'Indian citizen',
      relocation: '',
    });
    const after = await listFormAnswers(me);
    expect(value(after, 'Notice period')).toBe('30 days');
    expect(value(after, 'Expected pay a year')).toBe('₹50 lakh');
    expect(value(after, 'Work permission')).toBe('Indian citizen');
    expect(value(after, 'Willing to move')).toBeUndefined();
    expect(await getOwnPay(me)).toEqual({ minimumPayInr: 4_200_000, currentPayInr: 3_700_000 });
    expect((await getPreferences(me)).noticePeriodDays).toBe(30);
    expect(await getAnswersForm(me)).toMatchObject({ expectedPayInr: 5_000_000 });
    await expect(
      saveAnswersForm(me, { ...(await getAnswersForm(me)), expectedPayInr: -1 }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('job sites', () => {
  it('are kept with a clean link to the person’s own page there', async () => {
    await saveSite(me, {
      site: 'linkedin',
      profileUrl: 'linkedin.com/in/asha-sample?utm_source=share',
    });
    await saveSite(me, { site: 'https://www.jobs.harbour.example/search?q=1' });
    expect((await getReadyList(me, at)).sites).toMatchObject([
      { site: 'linkedin', profileUrl: 'https://linkedin.com/in/asha-sample', found: 0 },
      { site: 'harbour.example', profileUrl: null },
    ]);
    await expect(
      saveSite(me, { site: 'naukri', profileUrl: 'https://naukri.com.evil.example/me' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(saveSite(me, { site: 'not a site' })).rejects.toMatchObject({
      code: 'validation',
    });
    await removeSite(me, 'linkedin');
    expect((await getReadyList(me, at)).sites.map(({ site }) => site)).toEqual(['harbour.example']);
  });
});

describe('jobs from an email', () => {
  it('join the list once, with a clean link, under their site', async () => {
    const input = { site: 'naukri', jobs: [NAUKRI] };
    expect(await keepMailJobs(me, input, at)).toEqual({ added: 1, known: 0 });
    expect(await keepMailJobs(me, input, at)).toEqual({ added: 0, known: 1 });
    expect(
      await keepMailJobs(me, { site: 'indeed', jobs: [{ ...NAUKRI, url: null }] }, at),
    ).toEqual({ added: 0, known: 1 });
    const list = await getReadyList(me, at);
    const found = list.rows.find((one) => one.title === 'Growth Manager')!;
    expect(found).toMatchObject({
      companyName: 'Paperboat Money',
      where: 'Naukri',
      sites: ['naukri', 'indeed'],
      isBare: true,
      place: 'Pune',
    });
    expect(list.sites).toMatchObject([
      { site: 'naukri', found: 1, ready: 0, applied: 0 },
      { site: 'indeed', found: 1 },
    ]);
    expect((await getApplyLink(me, found.roleId))!.url).toBe(NAUKRI.url.split('?')[0]);
  });

  it('go to the company’s own page when Rolish has the same opening', async () => {
    const jobs = [
      {
        title: 'Senior Product Manager',
        company: 'Tidewater Pay (fictional)',
        place: '',
        url: 'https://www.linkedin.com/comm/jobs/view/3712345678/?midToken=x',
      },
    ];
    expect(await keepMailJobs(me, { site: 'linkedin', jobs }, at)).toEqual({ added: 1, known: 0 });
    expect(await row(world.roleId)).toMatchObject({
      where: 'Company’s page',
      sites: ['linkedin'],
      isBare: false,
    });
    expect((await getApplyLink(me, world.roleId))!.url).toBe(
      'https://jobs.tidewater.example/spm-checkout',
    );
    await setMatchState(me, world.roleId, 'dismissed');
    expect(await keepMailJobs(me, { site: 'linkedin', jobs }, at)).toMatchObject({ added: 0 });
    expect(await row(world.roleId)).toBeUndefined();
  });

  it('never keep a link to another site', async () => {
    const url = 'https://evil.example/job-listings-growth-301226500124';
    await keepMailJobs(me, { site: 'naukri', jobs: [{ ...NAUKRI, url }] }, at);
    const { rows } = await getPool().query(
      `SELECT url FROM job_finds UNION ALL SELECT url FROM job_sources
       UNION ALL SELECT apply_url FROM roles WHERE owner_user_id IS NOT NULL`,
    );
    expect(JSON.stringify(rows)).not.toMatch(/evil/);
    const [found] = (await getReadyList(me, at)).rows.filter((one) => one.isBare);
    expect(await getApplyLink(me, found!.roleId)).toMatchObject({
      url: 'https://www.naukri.com/',
      isExact: false,
    });
  });

  it('stop at a number a day, and old ones nobody touched make room', async () => {
    const many = (from: number, count: number) =>
      Array.from({ length: count }, (_, n) => ({
        title: `Growth Manager ${from + n}`,
        company: 'Paperboat Money',
        place: 'Pune',
        url: null,
      }));
    await keepMailJobs(me, { site: 'naukri', jobs: many(0, 3) }, at);
    await getPool().query(
      `INSERT INTO job_finds (user_id, role_id, site, found_at)
       SELECT $1, $2, 'x' || n || '.example', $3 FROM generate_series(1, $4::int) n`,
      [me, world.roleId, NOW, FINDS_PER_DAY - 3],
    );
    await expect(keepMailJobs(me, { site: 'naukri', jobs: many(9, 1) }, at)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    const later = { now: new Date(NOW.getTime() + 31 * 86_400_000) };
    await keepMailJobs(me, { site: 'naukri', jobs: many(20, 1) }, later);
    const titles = (await getReadyList(me, later)).rows.map(({ title }) => title);
    expect(titles.filter((title) => title.startsWith('Growth'))).toEqual(['Growth Manager 20']);
  });

  it('take the post when the person pastes it', async () => {
    await keepMailJobs(me, { site: 'naukri', jobs: [{ ...NAUKRI, url: null }] }, at);
    const [found] = (await getReadyList(me, at)).rows.filter((one) => one.isBare);
    const { roleId } = await addPost(
      me,
      found!.roleId,
      'Own growth for a money app, from the first visit to the first transfer. SQL needed.',
      at,
    );
    const rows = (await getReadyList(me, at)).rows.filter((one) => one.title === 'Growth Manager');
    expect(rows).toMatchObject([{ roleId, isBare: false, sites: ['naukri'] }]);
  });
});

describe('“we received your application”', () => {
  const said = { site: 'naukri', job: NAUKRI };

  it('moves the job to Applied, once, and can be taken back', async () => {
    await keepMailJobs(me, { site: 'naukri', jobs: [NAUKRI] }, at);
    const { roleId, isNew } = await takeReceipt(me, said, at);
    expect(isNew).toBe(true);
    expect(await row(roleId)).toMatchObject({
      state: 'applied',
      where: 'Naukri',
      isFromReceipt: true,
    });
    expect(await takeReceipt(me, said, at)).toMatchObject({ roleId, isNew: false });
    await undoReceipt(me, roleId, at);
    expect(await row(roleId)).toMatchObject({ state: 'get' });
    // The same email read again does not go against what they said.
    expect(await takeReceipt(me, said, at)).toMatchObject({ isNew: false });
    expect(await row(roleId)).toMatchObject({ state: 'get' });
  });

  it('puts a job on the tracker that Rolish did not know', async () => {
    const { roleId } = await takeReceipt(me, said, at);
    expect(await row(roleId)).toMatchObject({ state: 'applied', title: 'Growth Manager' });
    await expect(removeJob(me, roleId)).rejects.toMatchObject({ code: 'conflict' });
  });
});
