import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { GET as getJobFile } from '@/app/api/panel/apply/[id]/profile-resume/route';
import { POST as postNext } from '@/app/api/panel/apply/next/route';
import { POST as postRestore } from '@/app/api/panel/apply/restore/report/route';
import { GET as getUsual } from '@/app/api/panel/apply/restore/resume/route';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { uploadName } from './profile-resume';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { createPanelCode, redeemPanelCode } from '@/modules/panel/pairing';
import { addJob } from '@/modules/reach';
import { makeResumeFile } from '@/modules/resumes';
import { getPorts } from '@/ports/registry';
import { addCandidate, setUpPitchWorld } from '@/test/pitch';
import {
  allowSite,
  answerTask,
  approveJobs,
  askTrial,
  endTrial,
  forbidSite,
  getApplyCopy,
  getNaukriResume,
  getReady,
  getRestoreFile,
  getTaskProfileResume,
  leaseNext,
  listForRunner,
  listLeftOut,
  listTasks,
  prepareJob,
  reportRestore,
  reportTask,
  saveNaukriResume,
  saveUsualFile,
  sayApplied,
  settleRestore,
  settleUnconfirmed,
  stopTask,
} from './index';
import {
  LEASE_MS,
  nextResponseSchema,
  PROFILE_RESUME_MAX_BYTES,
  type NextTask,
} from './runner-contract';
import { CHOICES, RESUME_WORDING } from './runner-sites';
import { READY_TASK } from './write';

const NOW = new Date('2026-12-30T07:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const DAY = 24 * 3_600_000;
const ONE = 901;
const TWO = 902;
const { version } = RESUME_WORDING;
let me: number;

beforeEach(async () => {
  me = (await setUpPitchWorld()).asha;
  (getPorts().llm as FakeLlm).answer(READY_TASK, () => fixtures[READY_TASK]);
});
afterAll(() => closeDb());

async function readyJob(n: number, user = me, link?: string): Promise<number> {
  const { roleId } = await addJob(user, {
    title: `Growth Manager ${n}`,
    company: 'Paperboat Money',
    description: 'Own growth for a money app, from the first visit to the first transfer.',
    link:
      link ??
      `https://www.naukri.com/job-listings-growth-manager-paperboat-money-pune-30122650${1000 + n}`,
  });
  await prepareJob(user, roleId, { now: NOW });
  return roleId;
}
const approve = async (roleIds: number[], now = NOW) =>
  approveJobs(
    me,
    {
      jobs: await Promise.all(
        roleIds.map(async (roleId) => ({ roleId, version: (await getReady(me, roleId))!.version })),
      ),
    },
    now,
  );
const allow = async (mode: 'update' | 'leave' = 'update', user = me) => {
  await allowSite(
    user,
    {
      group: 'naukri',
      version: CHOICES.naukri.version,
      resume: { mode, usual: mode === 'update' ? 'rolish' : null, version },
    },
    NOW,
  );
  await getPool().query('UPDATE apply_site_choices SET first_sent_at = $1', [NOW]);
};
/** Jobs in line on Naukri, with the update option on. */
async function inLine(count: number): Promise<number[]> {
  const roleIds: number[] = [];
  for (let n = 1; n <= count; n += 1) roleIds.push(await readyJob(n));
  await allow();
  await approve(roleIds);
  return roleIds;
}
const nextUp = (now = NOW, browser = ONE) => leaseNext(me, browser, ['naukri', 'linkedin'], now);
const next = async (now = NOW) => (await nextUp(now)).task!;
const report = (id: number, body: Parameters<typeof reportTask>[3], now = NOW, browser = ONE) =>
  reportTask(me, browser, id, body, now);
const ready = ({ profileResume }: NextTask) => ({
  state: 'resume_ready' as const,
  fileName: profileResume!.name,
  shownDate: 'Uploaded on Dec 30, 2026',
  version: profileResume!.version,
});
const proof = 'You have successfully applied';
async function sendOne(now = NOW): Promise<NextTask> {
  const task = await next(now);
  await report(task.id, { state: 'updating_resume' }, now);
  await report(task.id, ready(task), now);
  await report(task.id, { state: 'submitting' }, now);
  await report(task.id, { state: 'applied', proof }, now);
  return task;
}
const conflict = { code: 'conflict' };

describe('the choice', () => {
  it('is made together with the switch, and is kept with its day and wording', async () => {
    const input = { group: 'naukri', version: CHOICES.naukri.version };
    await expect(allowSite(me, input, NOW)).rejects.toThrow(/Naukri resume/);
    await expect(
      allowSite(me, { ...input, resume: { mode: 'update', usual: 'rolish', version: 'old' } }, NOW),
    ).rejects.toMatchObject(conflict);
    await allow();
    const { rows } = await getPool().query(
      'SELECT mode, wording, chosen_at, usual_kind FROM apply_profile_resumes',
    );
    expect(rows).toEqual([
      { mode: 'update', wording: version, chosen_at: NOW, usual_kind: 'rolish' },
    ]);
  });

  it('cannot be "update" without a resume that goes back', async () => {
    for (const usual of [null, 'file'] as const) {
      await expect(saveNaukriResume(me, { mode: 'update', usual, version }, NOW)).rejects.toThrow(
        /goes back/,
      );
    }
    expect(await getNaukriResume(me, NOW)).toMatchObject({ mode: null, usual: null });
  });

  it('replaces nothing for somebody who was switched on before and has not answered', async () => {
    const roleIds = [await readyJob(1), await readyJob(2)];
    await allow('leave');
    await getPool().query('DELETE FROM apply_profile_resumes');
    await approve(roleIds);
    const task = await next();
    expect(task.profileResume).toBeNull();
    await expect(report(task.id, { state: 'updating_resume' })).rejects.toMatchObject(conflict);
    await report(task.id, { state: 'submitting' });
    await report(task.id, { state: 'applied', proof });
    expect(await getNaukriResume(me, NOW)).toMatchObject({ mode: null, state: 'usual' });
    await saveNaukriResume(me, { mode: 'update', usual: 'rolish', version }, NOW);
    expect((await next()).profileResume).not.toBeNull();
  });

  it('is only for Naukri', async () => {
    const roleId = await readyJob(1, me, 'https://www.linkedin.com/jobs/view/3712345678/');
    await allow();
    await allowSite(me, { group: 'linkedin', version: CHOICES.linkedin.version }, NOW);
    await approve([roleId]);
    expect((await next()).profileResume).toBeNull();
  });
});

describe('their usual file', () => {
  const pdf = (size = 100) => {
    const bytes = new Uint8Array(size);
    bytes.set(new TextEncoder().encode('%PDF-1.7'));
    return bytes;
  };

  it('must be a PDF under 2 MB', async () => {
    const bytes = new TextEncoder().encode('hello there');
    await expect(saveUsualFile(me, { name: 'a.pdf', bytes }, NOW)).rejects.toThrow(/PDF/);
    await expect(
      saveUsualFile(me, { name: 'a.pdf', bytes: pdf(PROFILE_RESUME_MAX_BYTES) }, NOW),
    ).rejects.toThrow(/2 MB/);
  });

  it('is kept under its own plain name, replaces the one before, and goes back', async () => {
    const { storage } = getPorts();
    await saveUsualFile(me, { name: 'old.pdf', bytes: pdf() }, NOW);
    const keyOf = async () =>
      (await getPool().query('SELECT usual_key AS key FROM apply_profile_resumes')).rows[0].key;
    const old = await keyOf();
    await saveUsualFile(me, { name: '../Asha: résumé (new).pdf', bytes: pdf(200) }, NOW);
    expect(await storage.exists(old)).toBe(false);
    // Uploading chooses nothing by itself.
    expect(await getNaukriResume(me, NOW)).toMatchObject({ mode: null, usual: null });
    const [roleId] = [await readyJob(1)];
    await allow('leave');
    await saveNaukriResume(me, { mode: 'update', usual: 'file', version }, NOW);
    await approve([roleId]);
    await sendOne();
    const { restore } = await nextUp();
    expect(restore?.resume.name).toMatch(/^Asha resume new-30Dec-\d{6}\.pdf$/);
    expect((await getRestoreFile(me, ONE, NOW)).bytes).toHaveLength(200);
    await expect(getRestoreFile(me, TWO, NOW)).rejects.toMatchObject({ code: 'not_found' });
    expect(await storage.exists(await keyOf())).toBe(true);
  });
});

const OURS = /^Asha-Sample-Resume-\d{1,2}[A-Z][a-z]{2}-\d{6}\.pdf$/;

describe('the file for the profile', () => {
  it('has the clock in India in its name', () => {
    const at = new Date('2026-12-31T20:16:07Z');
    expect(uploadName('Asha-Sample-Resume.pdf', at)).toBe('Asha-Sample-Resume-1Jan-014607.pdf');
    expect(uploadName('Asha-Sample-Resume.pdf', null)).toBe('Asha-Sample-Resume.pdf');
  });

  it('has another name every time, also in the same moment', async () => {
    await inLine(2);
    const names: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const task = await next();
      names.push(task.profileResume!.name);
      expect((await getTaskProfileResume(me, ONE, task.id, NOW)).name).toBe(names.at(-1));
      await report(task.id, { state: 'updating_resume' });
      await report(task.id, ready(task));
      await report(task.id, { state: 'submitting' });
      await report(task.id, { state: 'applied', proof });
    }
    const { restore } = await nextUp();
    names.push(restore!.resume.name);
    expect((await getRestoreFile(me, ONE, NOW)).name).toBe(names.at(-1));
    expect(new Set(names).size).toBe(3);
  });

  it('is named after the person only, is under 2 MB and names no company', async () => {
    const [roleId] = await inLine(1);
    await getPool().query(
      `UPDATE ready_applications SET resume = jsonb_set(resume, '{resume,summary}', $2)
       WHERE role_id = $1`,
      [roleId, JSON.stringify('Six years in payments. I want to grow Paperboat Money in Pune.')],
    );
    await stopTask(me, (await listTasks(me, NOW))[0]!.id, NOW);
    await approve([roleId!]);
    const task = await next();
    expect(task.profileResume!.name).toMatch(OURS);
    expect(task.profileResume!.url).toMatch(/\/api\/panel\/apply\/\d+\/profile-resume$/);
    const file = await getTaskProfileResume(me, ONE, task.id, NOW);
    expect(file.bytes.length).toBeLessThan(PROFILE_RESUME_MAX_BYTES);
    expect(new TextDecoder().decode(file.bytes.subarray(0, 5))).toBe('%PDF-');
    expect(await listLeftOut(me, roleId!)).toEqual(['I want to grow Paperboat Money in Pune.']);
    await expect(getTaskProfileResume(me, TWO, task.id, NOW)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('before Apply is pressed', () => {
  it('needs the resume of this very application to be there', async () => {
    await inLine(1);
    const task = await next();
    const press = () => report(task.id, { state: 'submitting' });
    await expect(press()).rejects.toThrow(/not on the profile yet/);
    await expect(report(task.id, ready(task))).rejects.toMatchObject(conflict);
    await report(task.id, { state: 'updating_resume' });
    expect((await listTasks(me, NOW))[0]).toMatchObject({ isUpdatingResume: true });
    await expect(press()).rejects.toMatchObject(conflict);
    await expect(
      report(task.id, { ...ready(task), version: 'f'.repeat(64) }),
    ).rejects.toMatchObject(conflict);
    await expect(report(task.id, { ...ready(task), fileName: 'Old_CV.pdf' })).rejects.toMatchObject(
      conflict,
    );
    // The name of another upload of the same day.
    await expect(
      report(task.id, { ...ready(task), fileName: 'Asha-Sample-Resume-30Dec-000000.pdf' }),
    ).rejects.toMatchObject(conflict);
    const shown = task.profileResume!.name.toLowerCase().replaceAll('-', '_');
    await report(task.id, { ...ready(task), fileName: shown });
    await press();
    await report(task.id, { state: 'applied', proof });
    const { rows } = await getPool().query('SELECT profile_shown AS shown FROM apply_tasks');
    expect(rows[0].shown).toBe(`${shown} · Uploaded on Dec 30, 2026`);
  });

  it('holds for the person’s own press too', async () => {
    await inLine(1);
    await getPool().query('UPDATE apply_site_choices SET first_sent_at = NULL');
    const task = await next();
    const open = () => report(task.id, { state: 'needs_you', reason: 'send' });
    await expect(open()).rejects.toMatchObject(conflict);
    await report(task.id, { state: 'updating_resume' });
    await report(task.id, ready(task));
    await open();
  });

  it('does not count for a page that Naukri led on to', async () => {
    await inLine(1);
    await allowSite(me, { group: 'company', version: CHOICES.company.version }, NOW);
    const task = await next();
    await report(task.id, { state: 'submitting', appliedOn: 'greenhouse' });
    await report(task.id, { state: 'applied', proof, appliedOn: 'greenhouse' });
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'usual' });
  });

  it('starts again with the upload in every new lease', async () => {
    await inLine(1);
    const task = await next();
    await report(task.id, { state: 'updating_resume' });
    await report(task.id, ready(task));
    const after = later(LEASE_MS + 1000);
    const again = await next(after);
    expect(again.id).toBe(task.id);
    await expect(report(again.id, { state: 'submitting' }, after)).rejects.toMatchObject(conflict);
  });

  it('is refused when the resume has another look since', async () => {
    await inLine(1);
    const task = await next();
    await report(task.id, { state: 'updating_resume' });
    await getPool().query(
      `INSERT INTO resume_settings (user_id, settings) VALUES ($1, '{}') ON CONFLICT DO NOTHING`,
      [me],
    );
    await getPool().query(
      `UPDATE ready_applications SET resume = jsonb_set(resume, '{resume,fullName}', '"Asha S"')`,
    );
    await expect(report(task.id, ready(task))).rejects.toMatchObject(conflict);
  });

  it('leaves an application that is half way alone', async () => {
    await inLine(1);
    const task = await next();
    await report(task.id, { state: 'updating_resume' });
    await report(task.id, ready(task));
    await report(task.id, { state: 'submitting' });
    const questions = [{ question: 'Years of SQL?' }];
    await report(task.id, { state: 'needs_you', reason: 'question', questions });
    expect(await nextUp()).toEqual({ task: null, restore: null });
    const answers = [{ question: 'Years of SQL?', answer: '6', isKept: false }];
    await answerTask(me, task.id, { answers }, NOW);
    const again = await next();
    expect(again).toMatchObject({ id: task.id, resumed: true, profileResume: null });
    await expect(report(task.id, { state: 'updating_resume' })).rejects.toMatchObject(conflict);
    await report(task.id, { state: 'submitting' });
  });
});

describe('one application at a time holds the profile', () => {
  it('goes from one job to the next without the usual one in between', async () => {
    await inLine(2);
    const one = await sendOne();
    const two = await next();
    expect(two.id).not.toBe(one.id);
    expect(two.profileResume).not.toBeNull();
    await report(two.id, { state: 'updating_resume' });
  });

  it('waits while one needs the person, and says for which', async () => {
    const [first] = await inLine(2);
    const one = await next();
    await report(one.id, { state: 'updating_resume' });
    await report(one.id, { state: 'needs_you', reason: 'resume_not_updated' });
    expect(await nextUp()).toEqual({ task: null, restore: null });
    const waiting = (await listTasks(me, NOW)).find(({ state }) => state === 'approved');
    expect(waiting?.waitsFor).toEqual({ roleId: first, title: 'Growth Manager 1' });
    expect((await listForRunner(me, NOW)).restore).toEqual({
      site: 'naukri',
      purpose: 'usual',
      state: 'held',
    });
    await stopTask(me, one.id, NOW);
    expect((await next()).id).toBe(waiting?.id);
  });

  it('waits also after one that ended unclear, until the person says how', async () => {
    await inLine(2);
    const one = await next();
    await report(one.id, { state: 'updating_resume' });
    await report(one.id, ready(one));
    await report(one.id, { state: 'submitting' });
    await report(one.id, { state: 'unconfirmed' });
    expect(await nextUp()).toEqual({ task: null, restore: null });
    await settleUnconfirmed(me, one.id, true, NOW);
    expect((await next()).id).not.toBe(one.id);
  });

  it('does not hold up other sites', async () => {
    await inLine(1);
    const one = await next();
    await report(one.id, { state: 'updating_resume' });
    await report(one.id, { state: 'needs_you', reason: 'captcha' });
    const other = await readyJob(9, me, 'https://www.linkedin.com/jobs/view/3712345678/');
    await allowSite(me, { group: 'linkedin', version: CHOICES.linkedin.version }, NOW);
    await approve([other]);
    expect((await next()).site).toBe('linkedin');
  });

  it('puts the usual one back first when they choose to leave the profile alone', async () => {
    await inLine(2);
    await sendOne();
    await saveNaukriResume(me, { mode: 'leave', usual: null, version }, NOW);
    const { task, restore } = await nextUp();
    expect(task).toBeNull();
    await reportRestore(me, ONE, restored(restore!), NOW);
    expect((await next()).profileResume).toBeNull();
  });
});

const restored = ({ resume }: NonNullable<Awaited<ReturnType<typeof nextUp>>['restore']>) => ({
  state: 'restored' as const,
  fileName: resume.name,
  shownDate: 'Uploaded on Dec 30, 2026',
  version: resume.version,
});

describe('putting the usual one back', () => {
  it('comes when the line is empty, to one browser, and says when it was done', async () => {
    await inLine(1);
    expect((await listForRunner(me, NOW)).restore).toBeNull();
    await sendOne();
    expect((await listForRunner(me, NOW)).restore).toEqual({
      site: 'naukri',
      purpose: 'usual',
      state: 'due',
    });
    const { task, restore } = await nextUp();
    expect(task).toBeNull();
    expect(restore).toMatchObject({
      site: 'naukri',
      resume: { name: expect.stringMatching(OURS) },
    });
    expect(await nextUp(NOW, TWO)).toEqual({ task: null, restore: null });
    expect((await listForRunner(me, NOW)).restore).toMatchObject({ state: 'running' });
    await expect(reportRestore(me, TWO, restored(restore!), NOW)).rejects.toMatchObject(conflict);
    await expect(
      reportRestore(me, ONE, { ...restored(restore!), version: 'f'.repeat(64) }, NOW),
    ).rejects.toMatchObject(conflict);
    await reportRestore(me, ONE, restored(restore!), NOW);
    await reportRestore(me, ONE, restored(restore!), NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'usual', putBackAt: NOW });
    expect(await nextUp()).toEqual({ task: null, restore: null });
  });

  it('is never given in the middle of an application, and nothing else goes meanwhile', async () => {
    await inLine(1);
    const task = await next();
    await report(task.id, { state: 'updating_resume' });
    expect(await nextUp()).toEqual({ task: null, restore: null });
    await stopTask(me, task.id, NOW);
    expect((await nextUp()).restore).not.toBeNull();
    await approve([await readyJob(5)]);
    expect(await nextUp()).toEqual({ task: null, restore: null });
  });

  it('comes also after they switched Naukri off', async () => {
    await inLine(2);
    await sendOne();
    await forbidSite(me, 'naukri', NOW);
    expect((await nextUp()).restore).not.toBeNull();
  });

  it('comes when the rest of the line has to wait for tomorrow', async () => {
    await inLine(2);
    const one = await sendOne();
    await getPool().query(
      `WITH r AS (
         INSERT INTO roles (company_id, owner_user_id, provider, external_id, title, description_text, apply_url,
                            india_fit, content_hash, first_seen_at, last_seen_at)
         SELECT company_id, owner_user_id, provider, 'copy' || n, title, description_text, apply_url, india_fit,
                content_hash, first_seen_at, last_seen_at
         FROM roles, generate_series(1, 24) n
         WHERE id = (SELECT role_id FROM apply_tasks WHERE id = $3) RETURNING id)
       INSERT INTO apply_tasks (user_id, role_id, site, url, state, version, approved_at, submitted_at)
       SELECT $1, id, 'naukri', 'https://x.example', 'applied', repeat('x', 64), $2, $2 FROM r`,
      [me, NOW, one.id],
    );
    const { restore } = await nextUp();
    await reportRestore(me, ONE, restored(restore!), NOW);
    expect(await nextUp()).toEqual({ task: null, restore: null });
    expect((await nextUp(later(DAY))).task?.profileResume).not.toBeNull();
  });

  it('waits a day for one that ended unclear, and no longer', async () => {
    await inLine(1);
    const one = await next();
    await report(one.id, { state: 'updating_resume' });
    await report(one.id, ready(one));
    await report(one.id, { state: 'submitting' });
    await report(one.id, { state: 'unconfirmed' });
    expect((await nextUp(later(DAY - 1000))).restore).toBeNull();
    expect((await nextUp(later(DAY + 1000))).restore).not.toBeNull();
  });

  it('is tried again when a browser goes away, and in the end asks the person', async () => {
    await inLine(1);
    await sendOne();
    let now = NOW;
    for (let turn = 0; turn < 3; turn += 1) {
      expect((await nextUp(now)).restore).not.toBeNull();
      now = new Date(now.getTime() + LEASE_MS + 1000);
    }
    expect((await nextUp(now)).restore).toBeNull();
    expect(await getNaukriResume(me, now)).toMatchObject({ state: 'failed' });
    await settleRestore(me, false, now);
    expect((await nextUp(now)).restore).not.toBeNull();
  });

  it('waits for the person when it cannot be done, and takes their word', async () => {
    await inLine(1);
    await sendOne();
    await nextUp();
    await reportRestore(me, ONE, { state: 'not_restored', reason: 'changed_page' }, NOW);
    expect(await nextUp()).toEqual({ task: null, restore: null });
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'failed' });
    expect((await listForRunner(me, NOW)).restore).toMatchObject({ state: 'failed' });
    await settleRestore(me, true, NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'usual', putBackAt: NOW });
  });

  it('does not go to Naukri again once it said stop', async () => {
    await inLine(1);
    await sendOne();
    await nextUp();
    await reportRestore(me, ONE, { state: 'not_restored', reason: 'blocked' }, NOW);
    expect(await nextUp()).toEqual({ task: null, restore: null });
    await expect(settleRestore(me, false, NOW)).rejects.toThrow(/Turn Naukri on/);
    await allow();
    await settleRestore(me, false, NOW);
    expect((await nextUp()).restore).not.toBeNull();
  });

  it('comes after they said themself that they applied', async () => {
    const [roleId] = await inLine(1);
    const one = await next();
    await report(one.id, { state: 'updating_resume' });
    await report(one.id, { state: 'needs_you', reason: 'changed_page' });
    expect((await nextUp()).restore).toBeNull();
    await sayApplied(me, roleId!, { now: NOW });
    expect((await nextUp()).restore).not.toBeNull();
  });
});

describe('one update alone, to see that it works', () => {
  it('puts a resume there with no application, and theirs back when they say so', async () => {
    await allow();
    await askTrial(me, NOW);
    await askTrial(me, NOW);
    expect((await listForRunner(me, NOW)).restore).toEqual({
      site: 'naukri',
      purpose: 'try',
      state: 'due',
    });
    const { task, restore } = await nextUp();
    expect(task).toBeNull();
    expect(restore).toMatchObject({
      purpose: 'try',
      resume: { name: expect.stringMatching(OURS) },
    });
    expect((await getRestoreFile(me, ONE, NOW)).bytes.length).toBeGreaterThan(1000);
    await expect(endTrial(me, NOW)).rejects.toMatchObject(conflict);
    await reportRestore(me, ONE, restored(restore!), NOW);
    await reportRestore(me, ONE, restored(restore!), NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({
      state: 'job',
      trial: 'there',
      triedShown: `${restore!.resume.name} · Uploaded on Dec 30, 2026`,
    });
    // It stays until they have looked.
    expect(await nextUp()).toEqual({ task: null, restore: null });
    await endTrial(me, NOW);
    const back = (await nextUp()).restore;
    expect(back).toMatchObject({ purpose: 'usual' });
    await reportRestore(me, ONE, restored(back!), NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'usual', trial: null });
    expect(await listTasks(me, NOW)).toEqual([]);
  });

  it('goes back by itself after a day', async () => {
    await allow();
    await askTrial(me, NOW);
    await reportRestore(me, ONE, restored((await nextUp()).restore!), NOW);
    expect((await nextUp(later(DAY - 1000))).restore).toBeNull();
    expect((await nextUp(later(DAY + 1000))).restore).toMatchObject({ purpose: 'usual' });
  });

  it('needs Naukri on, the update chosen, and no application on its way', async () => {
    await expect(askTrial(me, NOW)).rejects.toThrow(/Turn Naukri on/);
    await allow('leave');
    await expect(askTrial(me, NOW)).rejects.toThrow(/Choose first/);
    await inLine(1);
    await next();
    await expect(askTrial(me, NOW)).rejects.toThrow(/on its way/);
  });

  it('can be taken back before a browser has it, and nothing was replaced', async () => {
    await allow();
    await askTrial(me, NOW);
    await endTrial(me, NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({ state: 'usual', trial: null });
    expect(await nextUp()).toEqual({ task: null, restore: null });
  });

  it('goes before the line, and the next job’s resume may replace it', async () => {
    await inLine(1);
    await askTrial(me, NOW);
    const { restore } = await nextUp();
    expect(restore?.purpose).toBe('try');
    await reportRestore(me, ONE, restored(restore!), NOW);
    await sendOne();
    expect((await nextUp()).restore?.purpose).toBe('usual');
  });

  it('says when it did not work, and can be tried again or put right', async () => {
    await allow();
    await askTrial(me, NOW);
    await nextUp();
    await reportRestore(me, ONE, { state: 'not_restored', reason: 'sign_in' }, NOW);
    expect(await getNaukriResume(me, NOW)).toMatchObject({ trial: 'failed', state: 'failed' });
    expect(await nextUp()).toEqual({ task: null, restore: null });
    await askTrial(me, NOW);
    expect((await nextUp()).restore?.purpose).toBe('try');
    await reportRestore(me, ONE, { state: 'not_restored', reason: 'changed_page' }, NOW);
    await endTrial(me, NOW);
    expect((await nextUp()).restore?.purpose).toBe('usual');
  });
});

describe('over the web', () => {
  const ask = (path: string, token: string, body?: object) =>
    new Request(`http://localhost:3000${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  const pair = async (user: number) => {
    const { code } = await createPanelCode(user);
    return (await redeemPanelCode({ code, deviceLabel: 'Chrome on a test' }, { address: null }))
      .token;
  };

  it('gives each file to the browser that has it, and to nobody else', async () => {
    await inLine(1);
    const [mine, theirs] = [await pair(me), await pair(await addCandidate('meera'))];
    const nextOf = async (token: string) =>
      nextResponseSchema.parse(
        await (await postNext(ask('/api/panel/apply/next', token, { sites: ['naukri'] }))).json(),
      );
    expect(await nextOf(theirs)).toEqual({ task: null, restore: null });
    const { task } = await nextOf(mine);
    const context = { params: Promise.resolve({ id: String(task!.id) }) };
    const fileFor = async (token: string) =>
      (await getJobFile(ask(new URL(task!.profileResume!.url).pathname, token), context)).status;
    expect([await fileFor(mine), await fileFor(theirs)]).toEqual([200, 404]);
    const usual = async (token: string) =>
      (await getUsual(ask('/api/panel/apply/restore/resume', token))).status;
    expect(await usual(mine)).toBe(404);
    const said = { state: 'not_restored', reason: 'sign_in' };
    expect((await postRestore(ask('/api/panel/apply/restore/report', theirs, said))).status).toBe(
      409,
    );
  });

  it('is in the copy of their data', async () => {
    await allow();
    expect((await getApplyCopy(me)).resumeOnNaukri).toMatchObject({
      beforeEachApplication: 'update',
      usualResume: 'rolish',
    });
    expect(await makeResumeFile(me, 'pdf')).not.toBeNull();
  });

  it('goes with the account, the uploaded file too', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7 the usual one');
    await saveUsualFile(me, { name: 'usual.pdf', bytes }, NOW);
    await inLine(1);
    await sendOne();
    const { rows } = await getPool().query('SELECT usual_key AS key FROM apply_profile_resumes');
    const user = await loadUser(me);
    const seen = captureNotices();
    await requestDeletionCode(user);
    await deleteAccount(user, codeIn(seen.at(-1)));
    await eraseClosedAccount(me);
    expect(await getPorts().storage.exists(rows[0].key)).toBe(false);
    const left = await getPool().query('SELECT 1 FROM apply_profile_resumes');
    expect(left.rows).toEqual([]);
  });
});
