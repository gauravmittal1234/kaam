import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { GET as getResumeFile } from '@/app/api/panel/apply/[id]/resume/route';
import { POST as postReport } from '@/app/api/panel/apply/[id]/report/route';
import { POST as postList } from '@/app/api/panel/apply/list/route';
import { POST as postNext } from '@/app/api/panel/apply/next/route';
import { closeDb, getPool } from '@/lib/db';
import { listPitches } from '@/modules/pitch';
import { addJob } from '@/modules/reach';
import { saveJob } from '@/modules/panel/job';
import { jobDraftSchema } from '@/modules/panel/contract';
import { createPanelCode, redeemPanelCode } from '@/modules/panel/pairing';
import { getPorts } from '@/ports/registry';
import { addCandidate, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import {
  allowSite,
  answerTask,
  approveJobs,
  forbidSite,
  getReady,
  getReadyList,
  keepMailJobs,
  leaseNext,
  listChoices,
  listForRunner,
  listSavedAnswers,
  listTasks,
  prepareJob,
  reportTask,
  saveWords,
  sayApplied,
  settleUnconfirmed,
  stopTask,
  takeReceipt,
} from './index';
import {
  LEASE_MS,
  listResponseSchema,
  nextResponseSchema,
  PORTAL_SITES,
  RUNNER_SITES,
  type RunnerSite,
} from './runner-contract';
import {
  CHOICES,
  groupOf,
  perDayOn,
  RESUME_WORDING,
  runnerLinkAt,
  runnerSiteOf,
} from './runner-sites';
import { READY_TASK } from './write';

const NOW = new Date('2026-12-30T07:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const SITES = [...RUNNER_SITES];
const ONE = 901;
const TWO = 902;
let world: PitchWorld;
let me: number;

beforeEach(async () => {
  world = await setUpPitchWorld();
  me = world.asha;
  (getPorts().llm as FakeLlm).answer(READY_TASK, () => fixtures[READY_TASK]);
});
afterAll(() => closeDb());

const naukriUrl = (n: number) =>
  `https://www.naukri.com/job-listings-growth-manager-paperboat-money-pune-30122650${1000 + n}`;
async function readyJob(n = 0, user = me, link = naukriUrl(n)): Promise<number> {
  const { roleId } = await addJob(user, {
    title: `Growth Manager ${n}`,
    company: 'Paperboat Money',
    description: 'Own growth for a money app, from the first visit to the first transfer.',
    link,
  });
  await prepareJob(user, roleId, { now: NOW });
  return roleId;
}
const allow = (user = me, site: RunnerSite = 'naukri') => {
  const group = groupOf(site);
  const resume = { mode: 'leave', usual: null, version: RESUME_WORDING.version };
  return allowSite(
    user,
    { group, version: CHOICES[group].version, ...(site === 'naukri' ? { resume } : {}) },
    NOW,
  );
};
/** One of theirs has gone through there before, so Rolish may press send. */
const proven = (site: RunnerSite = 'naukri') =>
  getPool().query(
    'UPDATE apply_site_choices SET first_sent_at = $3 WHERE user_id = $1 AND site = $2',
    [me, site, NOW],
  );
const approve = async (roleIds: number[], user = me) => {
  const jobs = await Promise.all(
    roleIds.map(async (roleId) => ({
      roleId,
      version: (await getReady(user, roleId))!.version,
    })),
  );
  return approveJobs(user, { jobs }, NOW);
};
async function approvedJob(n = 0): Promise<number> {
  const roleId = await readyJob(n);
  await allow();
  await proven();
  await approve([roleId]);
  return roleId;
}
const next = async (browser = ONE, now = NOW) => (await leaseNext(me, browser, SITES, now)).task;
const report = (id: number, body: Parameters<typeof reportTask>[3], browser = ONE, now = NOW) =>
  reportTask(me, browser, id, body, now);
const stateOf = async (now = NOW) => (await listTasks(me, now))[0]?.state;

describe('where Rolish may send', () => {
  it.each([
    ['https://job-boards.greenhouse.io/lantern/jobs/123', 'greenhouse'],
    ['https://jobs.lever.co/lantern/0a', 'lever'],
    ['https://jobs.ashbyhq.com/lantern/0a', 'ashby'],
    [naukriUrl(1), 'naukri'],
    ['https://www.naukri.com/mnjuser/profile', null],
    ['https://www.linkedin.com/jobs/view/3712345678/', 'linkedin'],
    ['https://in.linkedin.com/jobs/view/pm-at-lantern-3712345678?trk=x', 'linkedin'],
    ['https://www.linkedin.com/jobs/search/?currentJobId=3712345678&f_AL=true', 'linkedin'],
    ['https://www.linkedin.com/in/asha-sample/', null],
    ['https://www.linkedin.com/jobs/search/?keywords=pm', null],
    ['https://in.indeed.com/viewjob?jk=0a1b2c3d4e5f6071&from=serp', 'indeed'],
    ['https://in.indeed.com/jobs?q=pm&l=Pune&vjk=0a1b2c3d4e5f6071', 'indeed'],
    ['https://in.indeed.com/viewjob', null],
    ['https://www.foundit.in/job/growth-manager-lantern-pune-30122651', 'foundit'],
    ['https://www.shine.com/jobs/growth-manager/lantern/17234567', 'shine'],
    [
      'https://www.timesjobs.com/job-detail/growth-manager-lantern-pune-jobid-75123456',
      'timesjobs',
    ],
    ['https://www.instahyre.com/job-312345-growth-manager-at-lantern-pune/', 'instahyre'],
    ['https://www.hirist.tech/j/backend-engineer-lantern-1412345', 'hirist'],
    ['https://www.iimjobs.com/j/growth-manager-lantern-1512345.html', 'iimjobs'],
    ['https://cutshort.io/job/Growth-Manager-Pune-Lantern-aB3dE5fG', 'cutshort'],
    ['https://apna.co/job/pune/growth-manager-1012345678', 'apna'],
    [
      'https://internshala.com/job/detail/growth-manager-job-in-pune-at-lantern1735600000',
      'internshala',
    ],
    ['https://wellfound.com/jobs/3123456-growth-manager', 'wellfound'],
    ['https://www.workindia.in/jobs/growth-manager-pune-1234567/', 'workindia'],
    [
      'https://www.glassdoor.co.in/job-listing/growth-manager-lantern-JV_IC2856202.htm?jl=1009123456789',
      'glassdoor',
    ],
    ['https://www.linkedin.com.jobs.example/jobs/view/3712345678/', null],
    ['https://linkedln.com/jobs/view/3712345678/', null],
    ['https://notlinkedin.com/jobs/view/3712345678/', null],
    ['https://in-indeed.com/viewjob?jk=0a1b2c3d4e5f6071', null],
    ['https://indeed.com.apply.example/viewjob?jk=0a1b2c3d4e5f6071', null],
    ['https://foundit.in.example/job/growth-manager-lantern-pune-30122651', null],
    ['https://www.shine.com@evil.example/jobs/growth-manager/lantern/17234567', null],
    ['https://timesjobs.co/job-detail/growth-manager-jobid-75123456', null],
    ['https://apna.co.evil.example/job/pune/growth-manager-1012345678', null],
    ['https://www.glassdoor.co.in:8443/job-listing/x-JV_IC1.htm?jl=1009123456789', null],
    ['http://wellfound.com/jobs/3123456-growth-manager', null],
    ['https://jobs.lever.co.evil.example/x/y', null],
    ['http://jobs.lever.co/x/y', null],
    ['https://jobs.lever.co@evil.example/x/y', null],
    [null, null],
  ])('%s: %s', (link, site) => expect(runnerSiteOf(link)).toBe(site));

  it('opens the job itself, without what follows a person around', () => {
    expect(
      runnerLinkAt('https://www.linkedin.com/jobs/search/?currentJobId=3712345678&trk=me')?.url,
    ).toBe('https://www.linkedin.com/jobs/view/3712345678/');
    expect(runnerLinkAt('https://in.indeed.com/viewjob?jk=0a1b2c3d4e5f6071&tk=me')?.url).toBe(
      'https://in.indeed.com/viewjob?jk=0a1b2c3d4e5f6071',
    );
  });

  it('has a number a day, a wording and a name for each portal', () => {
    expect(PORTAL_SITES).toHaveLength(15);
    for (const site of PORTAL_SITES) {
      expect(CHOICES[site]).toMatchObject({ sites: [site], version: '2026-12-31' });
      expect(CHOICES[site].points.length).toBeGreaterThan(2);
    }
    const days = RUNNER_SITES.map((site) => [site, perDayOn(site)]);
    expect(days.filter(([, perDay]) => perDay !== 15)).toEqual([
      ['naukri', 25],
      ['linkedin', 10],
      ['indeed', 10],
    ]);
    for (const site of ['linkedin', 'indeed', 'cutshort', 'apna'] as const) {
      const { name, points } = CHOICES[site];
      expect(points[0]).toBe(
        `${name}’s rules do not allow tools that apply for you. It can restrict or close your account.`,
      );
    }
  });

  it('keeps the choice with its day and the wording they read', async () => {
    await expect(
      allowSite(me, { group: 'linkedin', version: '2026-12-30' }, NOW),
    ).rejects.toMatchObject({ code: 'conflict' });
    await allow(me, 'linkedin');
    const { rows } = await getPool().query(
      'SELECT site, wording, chosen_at FROM apply_site_choices',
    );
    expect(rows).toEqual([{ site: 'linkedin', wording: '2026-12-31', chosen_at: NOW }]);
  });
});

describe('nothing goes out without an approval', () => {
  it('of a job that is only ready, or on a site that is not allowed', async () => {
    const roleId = await readyJob();
    expect(await next()).toBeNull();
    await expect(approve([roleId])).rejects.toThrow(/Allow Rolish to apply on Naukri first/);
    await allow();
    expect(await next()).toBeNull();
    await approve([roleId]);
    expect(await next()).toMatchObject({ site: 'naukri', url: naukriUrl(0) });
  });

  it('of exactly these words', async () => {
    const roleId = await readyJob();
    await allow();
    const { version } = (await getReady(me, roleId))!;
    await saveWords(me, roleId, { why: 'Other words.' });
    await expect(approveJobs(me, { jobs: [{ roleId, version }] }, NOW)).rejects.toThrow(
      /changed since you read it/,
    );
    await approve([roleId]);
    await expect(saveWords(me, roleId, { why: 'Again.' })).rejects.toThrow(/Stop it first/);
    await expect(prepareJob(me, roleId, { now: NOW })).rejects.toThrow(/Stop it first/);
    // However the words came to change, the old approval is not for them.
    await getPool().query(`UPDATE ready_applications SET why = 'Not read'`);
    expect(await next()).toBeNull();
    expect(await listTasks(me, NOW)).toEqual([]);
  });

  it('of a job on a portal where the person sends it, or that they applied for', async () => {
    const link = 'https://jobs.example.in/openings/growth-manager-12345';
    const other = await readyJob(1, me, link);
    await allow();
    await expect(approve([other])).rejects.toThrow(/Rolish cannot send/);
    const roleId = await readyJob(2);
    await approve([roleId]);
    await sayApplied(me, roleId, { now: NOW });
    expect(await next()).toBeNull();
    expect(await stateOf()).toBe('applied');
  });

  it('takes the whole list or none of it', async () => {
    const [one, two] = [await readyJob(1), await readyJob(2)];
    await allow();
    const { version } = (await getReady(me, one))!;
    const jobs = [
      { roleId: one, version },
      { roleId: two, version: 'x'.repeat(64) },
    ];
    await expect(approveJobs(me, { jobs }, NOW)).rejects.toMatchObject({ code: 'conflict' });
    expect(await next()).toBeNull();
    expect(await approve([one, two])).toEqual({ approved: 2 });
  });

  it('and not once it was stopped, or its site turned off', async () => {
    const roleId = await approvedJob();
    const [task] = await listTasks(me, NOW);
    await stopTask(me, task!.id, NOW);
    expect(await next()).toBeNull();
    await approve([roleId]);
    await forbidSite(me, 'naukri', NOW);
    expect(await next()).toBeNull();
    expect((await listChoices(me, NOW)).find(({ group }) => group === 'naukri')).toMatchObject({
      isOn: false,
      isBlocked: false,
    });
  });
});

describe('the lease', () => {
  it('gives one application to one browser, also when both ask at once', async () => {
    await approvedJob(1);
    await approve([await readyJob(2)]);
    const got = await Promise.all([ONE, TWO, ONE, TWO].map((browser) => next(browser)));
    expect(got.filter(Boolean)).toHaveLength(1);
    // One at a time: the second waits until the first has ended.
    expect(await next(TWO)).toBeNull();
    const { id } = got.find(Boolean)!;
    const holder = (await getPool().query('SELECT leased_by FROM apply_tasks WHERE id = $1', [id]))
      .rows[0].leased_by;
    await expect(
      report(id, { state: 'submitting' }, holder === ONE ? TWO : ONE),
    ).rejects.toMatchObject({ code: 'conflict' });
    await report(id, { state: 'submitting' }, holder);
    await report(id, { state: 'applied', proof: 'You have applied' }, holder);
    expect((await next(TWO))!.id).not.toBe(id);
  });

  it('goes back in line when it is lost before the last press, and the old browser may not press', async () => {
    await approvedJob();
    const { id, leaseUntil } = (await next())!;
    expect(leaseUntil).toBe(later(LEASE_MS).toISOString());
    const gone = later(LEASE_MS + 1);
    expect(await next(TWO, later(LEASE_MS - 1))).toBeNull();
    await expect(report(id, { state: 'submitting' }, ONE, gone)).rejects.toMatchObject({
      code: 'conflict',
    });
    expect((await next(TWO, gone))!.id).toBe(id);
  });

  it('asks the person to look after three starts that came to nothing', async () => {
    await approvedJob();
    for (let n = 0; n < 3; n += 1) expect(await next(ONE, later(n * (LEASE_MS + 1)))).toBeTruthy();
    const end = later(3 * (LEASE_MS + 1));
    expect(await next(ONE, end)).toBeNull();
    expect((await listTasks(me, end))[0]).toMatchObject({
      state: 'needs_you',
      reason: 'changed_page',
    });
  });

  it('lost after the last press is unconfirmed, and never tried again by itself', async () => {
    const roleId = await approvedJob();
    const { id } = (await next())!;
    await report(id, { state: 'submitting' });
    const gone = later(LEASE_MS + 1);
    expect(await next(TWO, gone)).toBeNull();
    expect(await stateOf(gone)).toBe('unconfirmed');
    expect(await next(ONE, later(5 * LEASE_MS))).toBeNull();
    await expect(approve([roleId])).rejects.toThrow(/whether the last one went through/);
    // The person looked, and it had not gone. Only a new approval sends it again.
    await settleUnconfirmed(me, id, false, gone);
    expect(await next(ONE, gone)).toBeNull();
    await approve([roleId]);
    expect((await next(ONE, gone))!.id).toBe(id);
  });

  it.each([
    { state: 'needs_you', reason: 'changed_page' },
    { state: 'needs_you', reason: 'send' },
    { state: 'unconfirmed' },
  ] as const)('after the last press is unconfirmed when nobody can say: %o', async (said) => {
    await approvedJob();
    const { id } = (await next())!;
    await report(id, { state: 'submitting' });
    await report(id, said);
    expect(await stateOf()).toBe('unconfirmed');
  });
});

describe('what a site asks after the first press', () => {
  const questions = [{ question: 'How many years of SQL?' }];
  const pressed = async () => {
    await approvedJob();
    const { id, resumed } = (await next())!;
    expect(resumed).toBe(false);
    await report(id, { state: 'submitting' });
    return id;
  };

  it('is kept, answered, and carried on with, and the browser is told that it was pressed', async () => {
    const id = await pressed();
    await report(id, { state: 'needs_you', reason: 'question', questions });
    expect((await listTasks(me, NOW))[0]).toMatchObject({ state: 'needs_you', questions });
    const given = [{ question: questions[0]!.question, answer: '6', isKept: false }];
    await answerTask(me, id, { answers: given }, NOW);
    expect(await next()).toMatchObject({ id, resumed: true, answers: [{ answer: '6' }] });
    await report(id, { state: 'submitting' });
    await report(id, { state: 'applied', proof: 'Applied' });
    expect(await stateOf()).toBe('applied');
  });

  it.each(['sign_in', 'captcha', 'code', 'other_site', 'blocked'] as const)(
    'also when it is %s',
    async (reason) => {
      const id = await pressed();
      await report(id, { state: 'needs_you', reason });
      expect((await listTasks(me, NOW))[0]).toMatchObject({ state: 'needs_you', reason });
    },
  );

  it('is never pressed a second time: lost, stopped or approved again', async () => {
    const id = await pressed();
    const ask = () => report(id, { state: 'needs_you', reason: 'question', questions });
    await ask();
    const [task] = await listTasks(me, NOW);
    await expect(approve([task!.roleId])).rejects.toThrow(/Finish it first/);
    const given = [{ question: questions[0]!.question, answer: '6', isKept: false }];
    await answerTask(me, id, { answers: given }, NOW);
    await next();
    // Lost while it carried on.
    expect(await stateOf(later(LEASE_MS + 1))).toBe('unconfirmed');
    expect(await next(TWO, later(LEASE_MS + 1))).toBeNull();
  });

  it.each(['person', 'browser'])('is unconfirmed when the %s stops it then', async (who) => {
    const id = await pressed();
    await report(id, { state: 'needs_you', reason: 'captcha' });
    if (who === 'person') await stopTask(me, id, NOW);
    else {
      await answerTask(me, id, { answers: [] }, NOW);
      await next();
      await report(id, { state: 'stopped' });
    }
    expect(await stateOf()).toBe('unconfirmed');
  });

  it('is stopped when nothing was pressed after all, and does not count for the day', async () => {
    const id = await pressed();
    await report(id, { state: 'stopped' });
    expect(await listTasks(me, NOW)).toEqual([]);
    const naukri = (await listChoices(me, NOW)).find(({ group }) => group === 'naukri');
    expect(naukri).toMatchObject({ sentToday: 0 });
    const { roleId } = (await getReadyList(me, { now: NOW })).rows.filter(
      (row) => row.title === 'Growth Manager 0',
    )[0]!;
    await approve([roleId]);
    expect(await next()).toMatchObject({ id, resumed: false });
  });
});

describe('the first one on a portal', () => {
  const first = async () => {
    const roleId = await readyJob(1);
    await allow();
    await approve([roleId, await readyJob(2)]);
    const task = (await next())!;
    expect(task.mayPress).toBe(false);
    return task.id;
  };

  it('is sent by the person, and the next one waits for it', async () => {
    const id = await first();
    await expect(report(id, { state: 'submitting' })).rejects.toThrow(/Do not press/);
    await report(id, { state: 'needs_you', reason: 'send' });
    expect((await listTasks(me, NOW)).find((task) => task.id === id)).toMatchObject({
      state: 'needs_you',
      reason: 'send',
    });
    expect(await next(TWO)).toBeNull();
    // They pressed. The page says so to the browser, which has no lease any more.
    await report(id, { state: 'applied', proof: 'Applied' });
    expect((await listPitches(me)).map(({ applied }) => applied?.site)).toEqual(['Naukri']);
    // The server decides it, so another browser knows it too.
    expect(await next(TWO)).toMatchObject({ mayPress: true });
    const naukri = (await listChoices(me, NOW)).find(({ group }) => group === 'naukri');
    expect(naukri).toMatchObject({ sentToday: 1, mayPress: true });
  });

  it('is not proven by their own word, whichever way they give it', async () => {
    const id = await first();
    await report(id, { state: 'needs_you', reason: 'send' });
    const one = (await listTasks(me, NOW)).find((task) => task.id === id)!;
    await sayApplied(me, one.roleId, { now: NOW });
    const second = (await next())!;
    expect(second.mayPress).toBe(false);
    await report(second.id, { state: 'needs_you', reason: 'send' });
    await report(second.id, { state: 'sent_by_person' });
    expect((await listTasks(me, NOW)).map((task) => [task.state, task.confirmedBy])).toEqual([
      ['applied', 'person'],
      ['applied', 'person'],
    ]);
    await approve([await readyJob(3)]);
    expect(await next()).toMatchObject({ mayPress: false });
  });

  it('is proven by the site’s own email', async () => {
    const id = await first();
    await report(id, { state: 'needs_you', reason: 'send' });
    const { title } = (await listTasks(me, NOW)).find((task) => task.id === id)!;
    const n = Number(title.at(-1));
    const job = { title, company: 'Paperboat Money', url: naukriUrl(n) };
    await takeReceipt(me, { site: 'naukri', job }, { now: NOW });
    expect((await listTasks(me, NOW)).find((task) => task.id === id)).toMatchObject({
      confirmedBy: 'email',
    });
    expect(await next()).toMatchObject({ mayPress: true });
  });

  it('is not asked for on a company’s own form', async () => {
    const roleId = await readyJob(0, me, 'https://jobs.lever.co/lantern/0a1b');
    await allow(me, 'lever');
    await approve([roleId]);
    expect(await next()).toMatchObject({ site: 'lever', mayPress: true });
  });
});

describe('who presses, by site', () => {
  it('is always the person on Indeed, also after one was confirmed', async () => {
    const link = (n: number) => `https://in.indeed.com/viewjob?jk=0a1b2c3d4e5f607${n}`;
    await allow(me, 'indeed');
    await approve([await readyJob(1, me, link(1)), await readyJob(2, me, link(2))]);
    const one = (await next())!;
    await report(one.id, { state: 'needs_you', reason: 'send' });
    await report(one.id, { state: 'applied', proof: 'Your application has been submitted' });
    const two = (await next())!;
    expect(two.mayPress).toBe(false);
    await expect(report(two.id, { state: 'submitting' })).rejects.toThrow(/Do not press/);
  });

  it('is the person where there is no recipe, and "not yet" keeps it with them', async () => {
    const link = (n: number) => `https://www.foundit.in/job/growth-manager-pune-3012265${n}`;
    await allow(me, 'foundit');
    await approve([await readyJob(1, me, link(1)), await readyJob(2, me, link(2))]);
    const { id, mayPress } = (await next())!;
    expect(mayPress).toBe(false);
    await report(id, { state: 'needs_you', reason: 'by_hand' });
    // It does not hold up the next one.
    const two = (await next())!;
    expect(two.id).not.toBe(id);
    expect((await listTasks(me, NOW)).find((task) => task.id === id)).toMatchObject({
      state: 'needs_you',
      reason: 'by_hand',
    });
    await report(id, { state: 'sent_by_person' });
    expect((await listTasks(me, NOW)).find((task) => task.id === id)).toMatchObject({
      state: 'applied',
      confirmedBy: 'person',
      proof: null,
    });
    expect((await listPitches(me)).map(({ applied }) => applied?.site)).toEqual(['Foundit']);
    const { rows } = await getPool().query('SELECT first_sent_at FROM apply_site_choices');
    expect(rows).toEqual([{ first_sent_at: null }]);
    await report(two.id, { state: 'sent_by_person' });
    const foundit = (await listChoices(me, NOW)).find(({ group }) => group === 'foundit');
    expect(foundit).toMatchObject({ sentToday: 2, mayPress: false });
  });
});

describe('a portal that leads on to a company’s page', () => {
  const LINK = 'https://www.linkedin.com/jobs/view/3712345678/';
  const followed = async () => {
    await allow(me, 'linkedin');
    await approve([await readyJob(1, me, LINK)]);
    return (await next())!.id;
  };
  const standing = async (site: RunnerSite) =>
    (await listForRunner(me, NOW)).sites.find((one) => one.site === site);

  it('is counted and proven for the system of the form, never for the portal', async () => {
    await allow(me, 'greenhouse');
    const id = await followed();
    await report(id, { state: 'submitting', appliedOn: 'greenhouse' });
    await report(id, { state: 'applied', proof: 'Thank you', appliedOn: 'greenhouse' });
    expect(await listTasks(me, NOW)).toMatchObject([
      { site: 'linkedin', sentOn: 'greenhouse', confirmedBy: 'site' },
    ]);
    expect(await standing('greenhouse')).toMatchObject({ usedToday: 1, mayPress: true });
    expect(await standing('linkedin')).toMatchObject({ usedToday: 0, mayPress: false });
    expect((await listPitches(me)).map(({ applied }) => applied?.site)).toEqual([
      'the company’s page',
    ]);
  });

  it('is not pressed when that system is off, or its day is full', async () => {
    const id = await followed();
    const press = () => report(id, { state: 'submitting', appliedOn: 'greenhouse' });
    await expect(press()).rejects.toMatchObject({ code: 'conflict' });
    await allow(me, 'greenhouse');
    await getPool().query(
      `WITH r AS (
         INSERT INTO roles (company_id, provider, external_id, title, description_text, apply_url,
                            india_fit, content_hash, first_seen_at, last_seen_at)
         SELECT company_id, provider, 'copy' || n, title, description_text, apply_url, india_fit,
                content_hash, first_seen_at, last_seen_at
         FROM roles, generate_series(1, 15) n WHERE id = $3 RETURNING id)
       INSERT INTO apply_tasks (user_id, role_id, site, url, state, version, approved_at, submitted_at)
       SELECT $1, id, 'greenhouse', 'https://x.example', 'applied', repeat('x', 64), $2, $2 FROM r`,
      [me, NOW, world.roleId],
    );
    expect(await standing('greenhouse')).toMatchObject({ stopped: 'limit', usedToday: 15 });
    await expect(press()).rejects.toThrow(/Do not press/);
  });

  it('switches off the one that said stop', async () => {
    await allow(me, 'greenhouse');
    const id = await followed();
    await report(id, { state: 'needs_you', reason: 'blocked', appliedOn: 'greenhouse' });
    expect(await standing('greenhouse')).toMatchObject({ isOn: false, stopped: 'blocked' });
    expect(await standing('linkedin')).toMatchObject({ isOn: true, stopped: null });
  });
});

it('tells the panel how each site stands', async () => {
  const naukri = async () =>
    (await listForRunner(me, NOW)).sites.find(({ site }) => site === 'naukri');
  const off = { isOn: false, perDay: 25, usedToday: 0, mayPress: false, stopped: 'off' };
  expect((await listForRunner(me, NOW)).sites).toHaveLength(18);
  expect(await naukri()).toMatchObject(off);
  await allow();
  await approve([await readyJob()]);
  expect(await naukri()).toMatchObject({ isOn: true, stopped: null });
  const { id } = (await next())!;
  await report(id, { state: 'needs_you', reason: 'send' });
  expect(await naukri()).toMatchObject({ isOn: true, stopped: 'send' });
  await forbidSite(me, 'naukri', NOW);
  expect(await naukri()).toMatchObject(off);
});

describe('every way in ends in the same list', () => {
  const LINKEDIN = 'https://www.linkedin.com/jobs/view/3712345678/';
  const INDEED = 'https://in.indeed.com/viewjob?jk=0a1b2c3d4e5f6071';

  const canSend = async (company: string) =>
    (await getReadyList(me, { now: NOW })).rows.find((row) => row.companyName === company)?.sendsOn;

  it('from the side panel, a pasted link and an alert email', async () => {
    const description =
      'Own growth for a money app, from the first visit to the first transfer. '.repeat(4);
    const draft = jobDraftSchema.parse({
      title: 'Growth Manager',
      company: 'Tidewater Example',
      description,
      places: '',
      workMode: 'unstated',
      jobType: 'unstated',
      pay: '',
      experience: '',
      link: '',
      source: { site: 'LinkedIn', url: `${LINKEDIN}?trk=me`, isPost: false, howToApply: '' },
    });
    await saveJob(me, { job: draft, poster: null });
    await addJob(me, {
      title: 'Growth Lead',
      company: 'Lantern Example',
      description,
      link: INDEED,
    });
    await keepMailJobs(
      me,
      {
        site: 'foundit',
        jobs: [
          {
            title: 'Growth Head',
            company: 'Harbour Example',
            url: 'https://www.foundit.in/job/growth-head-harbour-pune-30122651',
          },
        ],
      },
      { now: NOW },
    );
    expect(await canSend('Tidewater Example')).toBe('linkedin');
    expect(await canSend('Lantern Example')).toBe('indeed');
    expect(await canSend('Harbour Example')).toBe('foundit');
  });
});

describe('how it ends', () => {
  it('is applied only with the site’s own words, and is then on the tracker once', async () => {
    const roleId = await approvedJob();
    const { id } = (await next())!;
    await report(id, { state: 'submitting' });
    await report(id, { state: 'submitting' });
    expect(await listPitches(me)).toEqual([]);
    await report(id, { state: 'applied', proof: 'You have successfully applied' });
    await report(id, { state: 'applied', proof: 'You have successfully applied' });
    expect((await listPitches(me)).map(({ applied }) => applied)).toEqual([
      { on: '2026-12-30', site: 'Naukri' },
    ]);
    const row = (await getReadyList(me, { now: NOW })).rows.find((one) => one.roleId === roleId);
    expect(row).toMatchObject({ state: 'applied', task: { state: 'applied' } });
    await expect(approve([roleId])).rejects.toMatchObject({ code: 'conflict' });
  });

  it('is settled by the site’s email when the page did not say', async () => {
    await approvedJob();
    const { id } = (await next())!;
    await report(id, { state: 'submitting' });
    await report(id, { state: 'unconfirmed' });
    const job = { title: 'Growth Manager 0', company: 'Paperboat Money', url: naukriUrl(0) };
    await takeReceipt(me, { site: 'naukri', job }, { now: NOW });
    expect(await stateOf()).toBe('applied');
  });

  it('turns the site off when it says stop, until the person allows it again', async () => {
    await approvedJob(1);
    await approve([await readyJob(2)]);
    const { id } = (await next())!;
    await report(id, { state: 'needs_you', reason: 'blocked' });
    expect(await next()).toBeNull();
    expect((await listChoices(me, NOW)).find(({ group }) => group === 'naukri')).toMatchObject({
      isOn: false,
      isBlocked: true,
    });
    await expect(answerTask(me, id, { answers: [] }, NOW)).rejects.toMatchObject({
      code: 'conflict',
    });
    await allow();
    expect(await next()).not.toBeNull();
  });

  it('waits for the person to sign in before the next one on that site', async () => {
    await approvedJob(1);
    await approve([await readyJob(2)]);
    const { id } = (await next())!;
    await report(id, { state: 'needs_you', reason: 'sign_in' });
    expect(await next()).toBeNull();
    await answerTask(me, id, { answers: [] }, NOW);
    expect((await next())!.id).toBe(id);
  });
});

describe('a question that the form asks', () => {
  const questions = [
    { question: 'How many years of SQL?' },
    { question: 'Can you work nights?', options: ['Yes', 'No'] },
  ];

  it('is answered by the person, kept if they like, and the application goes on', async () => {
    await approvedJob(1);
    await approve([await readyJob(2)]);
    const { id } = (await next())!;
    await report(id, { state: 'needs_you', reason: 'question', questions });
    expect((await listTasks(me, NOW)).find((task) => task.id === id)).toMatchObject({
      state: 'needs_you',
      questions: [{ question: 'How many years of SQL?', known: '' }, { options: ['Yes', 'No'] }],
    });
    const say = (sql: string, nights: string) =>
      answerTask(
        me,
        id,
        {
          answers: [
            { question: questions[0]!.question, answer: sql, isKept: true },
            { question: questions[1]!.question, answer: nights, isKept: false },
          ],
        },
        NOW,
      );
    await expect(say('', 'No')).rejects.toThrow(/Answer every question/);
    await expect(say('6', 'Perhaps')).rejects.toThrow(/Choose one of the answers/);
    await say('6', 'No');
    expect(await listSavedAnswers(me)).toEqual([
      { question: 'How many years of SQL?', answer: '6' },
    ]);
    const again = (await next())!;
    expect(again).toMatchObject({
      id,
      answers: [
        { question: 'How many years of SQL?', answer: '6' },
        { question: 'Can you work nights?', answer: 'No' },
      ],
    });
    await report(id, { state: 'stopped' });
    // Another form gets only what they said to keep.
    expect((await next())!.answers).toEqual([{ question: 'How many years of SQL?', answer: '6' }]);
  });
});

it('says in the list whether Chrome lets the panel open the site', async () => {
  await approvedJob();
  const isInChrome = async () => (await listTasks(me, NOW))[0]?.isInChrome;
  expect(await isInChrome()).toBe(false);
  await leaseNext(me, ONE, ['lever'], NOW);
  expect(await isInChrome()).toBe(false);
  const { id } = (await next())!;
  expect(await isInChrome()).toBe(true);
  // The panel lets go of a site that said stop.
  await report(id, { state: 'needs_you', reason: 'blocked' });
  expect(await isInChrome()).toBe(false);
});

it('sends no more than the site’s number a day', async () => {
  await approvedJob();
  await getPool().query(
    `WITH r AS (
       INSERT INTO roles (company_id, provider, external_id, title, description_text, apply_url,
                          india_fit, content_hash, first_seen_at, last_seen_at)
       SELECT company_id, provider, 'copy' || n, title, description_text, apply_url, india_fit,
              content_hash, first_seen_at, last_seen_at
       FROM roles, generate_series(1, 25) n WHERE id = $3 RETURNING id)
     INSERT INTO apply_tasks (user_id, role_id, site, url, state, version, approved_at, submitted_at)
     SELECT $1, id, 'naukri', 'https://x.example', 'applied', repeat('x', 64), $2, $2 FROM r`,
    [me, NOW, world.roleId],
  );
  expect(await next()).toBeNull();
  expect((await listChoices(me, NOW)).find(({ group }) => group === 'naukri')).toMatchObject({
    sentToday: 25,
    perDay: 25,
  });
  // A new day in India.
  expect(await next(ONE, new Date('2026-12-30T18:31:00Z'))).not.toBeNull();
});

describe('the panel’s endpoints', () => {
  const connect = async (user: number) =>
    (
      await redeemPanelCode(
        { code: (await createPanelCode(user)).code, deviceLabel: 'Chrome' },
        { address: null },
      )
    ).token;
  const ask = (token: string, path: string, body?: unknown) =>
    new Request(`http://localhost${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const at = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });
  const NEXT = '/api/panel/apply/next';

  it('follow the contract, and are nobody else’s', async () => {
    await approvedJob();
    const [mine, second] = [await connect(me), await connect(me)];
    const theirs = await connect(await addCandidate('ravi'));
    expect((await postNext(ask('nonsense', NEXT, { sites: SITES }))).status).toBe(401);
    expect((await postNext(ask(mine, NEXT, {}))).status).toBe(400);
    expect(await (await postNext(ask(theirs, NEXT, { sites: SITES }))).json()).toEqual({
      task: null,
      restore: null,
    });
    expect(await (await postNext(ask(mine, NEXT, { sites: ['lever', 'new'] }))).json()).toEqual({
      task: null,
      restore: null,
    });

    const { task } = nextResponseSchema.parse(
      await (await postNext(ask(mine, NEXT, { sites: SITES }))).json(),
    );
    expect(task).toMatchObject({
      site: 'naukri',
      title: 'Growth Manager 0',
      company: 'Paperboat Money',
      resume: { name: 'Asha Sample - Resume.pdf' },
      mayPress: true,
      resumed: false,
      fields: { fullName: 'Asha Sample', firstName: 'Asha', currentPayInr: '3600000' },
    });
    // The least they accept is theirs alone.
    expect(JSON.stringify(task)).not.toMatch(/4200000|42 lakh/);

    const { id } = task!;
    const path = `/api/panel/apply/${id}`;
    const file = await getResumeFile(ask(mine, `${path}/resume`), at(id));
    expect(file.status).toBe(200);
    expect(new TextDecoder().decode((await file.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
    for (const token of [theirs, second]) {
      expect((await getResumeFile(ask(token, `${path}/resume`), at(id))).status).toBe(404);
    }
    const said = { state: 'submitting' };
    expect((await postReport(ask(theirs, `${path}/report`, said), at(id))).status).toBe(404);
    expect((await postReport(ask(second, `${path}/report`, said), at(id))).status).toBe(409);
    expect((await postReport(ask(mine, `${path}/report`, { state: 'sent' }), at(id))).status).toBe(
      400,
    );
    expect((await postReport(ask(mine, `${path}/report`, said), at('1e3'))).status).toBe(404);
    const done = await postReport(ask(mine, `${path}/report`, said), at(id));
    expect([done.status, await done.json()]).toEqual([200, { done: true }]);
  });

  it('lists what waits, for its owner only', async () => {
    const LIST = '/api/panel/apply/list';
    await approvedJob(1);
    await approve([await readyJob(2)]);
    const questions = [{ question: 'Can you work nights?', options: ['Yes', 'No'] }];
    const { id } = (await next())!;
    await report(id, { state: 'needs_you', reason: 'question', questions });
    const mine = await connect(me);
    const theirs = await connect(await addCandidate('ravi'));
    const read = async (token: string) =>
      listResponseSchema.parse(await (await postList(ask(token, LIST, {}))).json());
    const got = await read(mine);
    expect(got).toMatchObject({
      waiting: [{ site: 'naukri', title: 'Growth Manager 2', company: 'Paperboat Money' }],
      needsYou: [{ id, site: 'naukri', reason: 'question', questions }],
    });
    expect(got.sites.filter(({ isOn }) => isOn).map(({ site }) => site)).toEqual(['naukri']);
    const empty = await read(theirs);
    expect(empty).toMatchObject({ waiting: [], needsYou: [] });
    expect(empty.sites.some(({ isOn }) => isOn)).toBe(false);
    expect((await postList(ask('nonsense', LIST, {}))).status).toBe(401);
  });

  it('for somebody else’s application, every action says it is not there', async () => {
    await approvedJob();
    const ravi = await addCandidate('ravi');
    const [task] = await listTasks(me, NOW);
    const id = task!.id;
    for (const act of [
      () => stopTask(ravi, id, NOW),
      () => answerTask(ravi, id, { answers: [] }, NOW),
      () => settleUnconfirmed(ravi, id, true, NOW),
      () => reportTask(ravi, ONE, id, { state: 'applied', proof: 'x' }, NOW),
    ]) {
      await expect(act()).rejects.toMatchObject({ code: 'not_found' });
    }
    expect(await listTasks(ravi, NOW)).toEqual([]);
    expect(await stateOf()).toBe('approved');
  });
});
