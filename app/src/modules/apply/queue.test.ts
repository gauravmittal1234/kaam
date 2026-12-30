import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { GET as getResumeFile } from '@/app/api/panel/apply/[id]/resume/route';
import { POST as postReport } from '@/app/api/panel/apply/[id]/report/route';
import { POST as postNext } from '@/app/api/panel/apply/next/route';
import { closeDb, getPool } from '@/lib/db';
import { listPitches } from '@/modules/pitch';
import { addJob } from '@/modules/reach';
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
  leaseNext,
  listChoices,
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
import { LEASE_MS, nextResponseSchema, RUNNER_SITES } from './runner-contract';
import { CHOICES, runnerSiteOf } from './runner-sites';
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
const allow = (user = me) =>
  allowSite(user, { group: 'naukri', version: CHOICES.naukri.version }, NOW);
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
  await approve([roleId]);
  return roleId;
}
const next = (browser = ONE, now = NOW) => leaseNext(me, browser, SITES, now);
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
    ['https://www.linkedin.com/jobs/view/3712345678/', null],
    ['https://in.indeed.com/viewjob?jk=1', null],
    ['https://cutshort.io/job/x', null],
    ['https://jobs.lever.co.evil.example/x/y', null],
    ['http://jobs.lever.co/x/y', null],
    ['https://jobs.lever.co@evil.example/x/y', null],
    [null, null],
  ])('%s: %s', (link, site) => expect(runnerSiteOf(link)).toBe(site));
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
    const link = 'https://www.linkedin.com/jobs/view/3712345678/';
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

  it.each([{ state: 'needs_you', reason: 'captcha' }, { state: 'stopped' }] as const)(
    'after the last press is unconfirmed, whatever else is said: %o',
    async (said) => {
      await approvedJob();
      const { id } = (await next())!;
      await report(id, { state: 'submitting' });
      await report(id, said);
      expect(await stateOf()).toBe('unconfirmed');
    },
  );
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
    const roleId = await readyJob();
    await allow();
    await approve([roleId]);
    const [mine, second] = [await connect(me), await connect(me)];
    const theirs = await connect(await addCandidate('ravi'));
    expect((await postNext(ask('nonsense', NEXT, { sites: SITES }))).status).toBe(401);
    expect((await postNext(ask(mine, NEXT, {}))).status).toBe(400);
    expect(await (await postNext(ask(theirs, NEXT, { sites: SITES }))).json()).toEqual({
      task: null,
    });
    expect(await (await postNext(ask(mine, NEXT, { sites: ['lever', 'new'] }))).json()).toEqual({
      task: null,
    });

    const { task } = nextResponseSchema.parse(
      await (await postNext(ask(mine, NEXT, { sites: SITES }))).json(),
    );
    expect(task).toMatchObject({
      site: 'naukri',
      title: 'Growth Manager 0',
      company: 'Paperboat Money',
      resume: { name: 'Asha Sample - Resume.pdf' },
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
