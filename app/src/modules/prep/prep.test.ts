import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeWebSearch } from '@/adapters/fakes/fake-web-search';
import { getPool } from '@/lib/db';
import { indiaClock } from '@/lib/india-time';
import { eraseSteps } from '@/modules/account-deletion/steps';
import '@/worker/handlers';
import { addOutsideInterview } from '@/modules/interviews';
import { overridePorts, resetPorts } from '@/ports/registry';
import { LlmError } from '@/ports/llm';
import { addCandidate, draftedPitch, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { createTestUser } from '@/test/users';
import {
  deletePrep,
  domainOf,
  findPrepIdForInterview,
  getPrep,
  getPrepStatus,
  listAsksAtHand,
  listPreps,
  PREPS_PER_DAY,
  refreshPrep,
  startPrep,
} from './index';
import { runBrief, runPrepWriting } from './pipeline';

/** The same made-up company, answers and mistakes as the browser tests use. */
const FIXTURES = JSON.parse(readFileSync('e2e/fixtures/llm.json', 'utf8')) as Record<
  string,
  unknown
>;

let world: PitchWorld;
let search: FakeWebSearch;

const rows = async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
  (await getPool().query<T>(text, params)).rows;
const jobs = (kind: string) =>
  rows<{ payload: { briefId: number; prepId: number } }>(
    'SELECT payload FROM jobs WHERE kind = $1 ORDER BY id',
    [kind],
  );

/** Do the queued work for a pack, as the worker would. */
async function work(options: { now?: Date } = {}): Promise<void> {
  for (const { payload } of await jobs('prep.research')) await runBrief(payload.briefId, options);
  for (const { payload } of await jobs('prep.write')) {
    await runPrepWriting(payload.prepId, payload.briefId, options);
  }
}

beforeEach(async () => {
  world = await setUpPitchWorld();
  search = new FakeWebSearch(FIXTURES);
  overridePorts({ webSearch: search });
  for (const [task, answer] of Object.entries(FIXTURES)) {
    if (task.startsWith('prep.') && !task.startsWith('prep.research')) {
      world.llm.answer(task, () => answer);
    }
  }
});
afterAll(() => resetPorts());

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: { code?: string }) => error.code,
  );

describe('a pack from start to finish', () => {
  it('researches, writes, and keeps only what rests on something', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    expect(await getPrepStatus(world.asha, prepId)).toEqual({ status: 'researching' });
    await work();
    const prep = await getPrep(world.asha, prepId);
    expect(prep).toMatchObject({
      status: 'ready',
      companyName: 'Tidewater Pay (fictional)',
      failure: null,
    });
    const { pack, brief, sources } = prep?.ready ?? {};

    // Invented figures, facts without a source and a table row nobody reported are gone.
    expect(brief?.business.map((fact) => fact.text)).toEqual([
      'It earns 1.8% of each payment its merchants take.',
    ]);
    expect(brief?.moneyTable.rows.map((row) => row.label)).toEqual(['Revenue', 'Net profit']);
    // One page found by two searches is one source, and every number points at a source.
    expect(sources).toHaveLength(5);
    const news = brief?.news[0]?.sources[0] ?? 0;
    expect(sources?.[news - 1]?.url).toBe('https://news.example/pilot');

    // The made-up award, the made-up volume, the repeat and the generic question are gone.
    const all = JSON.stringify(pack);
    expect(all).not.toMatch(/award|5 million|biggest weakness|culture like|750 cities/);
    expect(pack?.questions).toHaveLength(6);
    expect(pack?.ask).toHaveLength(2);
    // The sum is ours: 12,000 × 25% × ₹20 lakh × 1.8%. The one dividing by zero is dropped.
    expect(pack?.practice.guesstimates).toHaveLength(1);
    expect(pack?.practice.guesstimates[0]?.results.at(-1)).toBeCloseTo(108_000_000);
  });

  it('gives the questions to ask during the interview, to their owner only', async () => {
    const pitchId = await draftedPitch(world);
    const { interviewId } = await addOutsideInterview(world.asha, {
      pitchId,
      companyName: '',
      roleTitle: '',
      startsAt: indiaClock(new Date(Date.now() + 86_400_000)).slice(0, 16),
      durationMinutes: 45,
      format: 'video',
      place: '',
      attendees: '',
      note: '',
    });
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    expect(await listAsksAtHand(world.asha, { interviewId })).toEqual([]);
    await work();
    const pack = (await getPrep(world.asha, prepId))?.ready?.pack;
    const asks = pack?.ask.map((each) => each.question);
    expect(asks).toHaveLength(2);
    expect(await listAsksAtHand(world.asha, { interviewId })).toEqual(asks);
    expect(await listAsksAtHand(world.asha, { pitchId })).toEqual(asks);
    const other = await createTestUser('ravi');
    expect(await listAsksAtHand(other, { interviewId })).toEqual([]);
    expect(await listAsksAtHand(other, { pitchId })).toEqual([]);
  });

  it('sends the search nothing about the candidate or the job', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    expect(search.requests).toHaveLength(4);
    const sent = JSON.stringify(search.requests);
    expect(sent).toContain('tidewater.example');
    expect(sent).not.toMatch(/Asha|Lantern|Senior Product Manager|drop-off/);
  });

  it('never sends the candidate’s name or pay to the AI', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const sent = JSON.stringify(world.llm.requests);
    expect(sent).toContain('checkout drop-off');
    expect(sent).not.toMatch(/Asha|4200000|3600000|42,00,000/);
  });

  it('gives up plainly when too little can be stood behind', async () => {
    for (const task of ['prep.questions.past', 'prep.questions.job']) {
      world.llm.answer(task, () => ({ questions: [] }));
    }
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const prep = await getPrep(world.asha, prepId);
    expect(prep?.status).toBe('failed');
    expect(prep?.failure).toContain('Too little');
    expect(prep?.ready).toBeNull();
  });
});

describe('one company, researched once', () => {
  it('uses what was found for the next candidate, with nothing of the first one in it', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const ravi = await addCandidate('ravi');
    const { prepId } = await startPrep(ravi, { roleId: world.roleId });
    expect(await getPrepStatus(ravi, prepId)).toEqual({ status: 'writing' });
    expect(await jobs('prep.research')).toHaveLength(1);
    const [brief] = await rows<{ all: string }>(
      'SELECT to_jsonb(b)::text AS all FROM company_briefs b',
    );
    expect(brief?.all).not.toMatch(/Asha|drop-off|user/i);
  });

  it('shares research that is still under way', async () => {
    const ravi = await addCandidate('ravi');
    const first = await startPrep(world.asha, { roleId: world.roleId });
    const second = await startPrep(ravi, { roleId: world.roleId });
    await work();
    expect(search.requests).toHaveLength(4);
    expect(await getPrepStatus(world.asha, first.prepId)).toEqual({ status: 'ready' });
    expect(await getPrepStatus(ravi, second.prepId)).toEqual({ status: 'ready' });
  });

  it('finds the company by its name alone when Rolish knows it, and by any way of writing its site', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    const typed = { roleTitle: 'Analyst', jobText: '', aboutInterview: '' };
    await startPrep(world.asha, { ...typed, companyName: 'Tidewater Pay (fictional)' });
    await startPrep(world.asha, {
      ...typed,
      companyName: 'TIDEWATER PAY (FICTIONAL)',
      website: 'https://www.tidewater.example/jobs?x=1',
    });
    expect(await jobs('prep.research')).toHaveLength(1);
    // Another company of the same name is another company.
    await startPrep(world.asha, {
      ...typed,
      companyName: 'Tidewater Pay (fictional)',
      website: 'tidewater.test',
    });
    expect(await jobs('prep.research')).toHaveLength(2);
  });

  it('looks again once it is older than two weeks', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const ravi = await addCandidate('ravi');
    const later = new Date(Date.now() + 14.1 * 24 * 60 * 60 * 1000);
    await startPrep(ravi, { roleId: world.roleId }, { now: later });
    expect(await jobs('prep.research')).toHaveLength(2);
  });
});

describe('whose it is', () => {
  it('shows, changes and deletes only the owner’s', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const ravi = await addCandidate('ravi');
    expect(await getPrep(ravi, prepId)).toBeNull();
    expect(await getPrepStatus(ravi, prepId)).toBeNull();
    expect(await listPreps(ravi)).toEqual([]);
    expect(await code(refreshPrep(ravi, prepId))).toBe('not_found');
    expect(await code(deletePrep(ravi, prepId))).toBe('not_found');
    expect(await listPreps(world.asha)).toEqual([
      expect.objectContaining({ id: prepId, companyId: world.companyId }),
    ]);
  });

  it('refuses a role outside the candidate’s matches and an interview of somebody else', async () => {
    const stranger = await createTestUser('stranger');
    expect(await code(startPrep(stranger, { roleId: world.roleId }))).toBe('not_found');
    const interviewId = await outside(world.asha);
    const ravi = await addCandidate('ravi');
    expect(await code(startPrep(ravi, { interviewId }))).toBe('not_found');
    expect(await findPrepIdForInterview(ravi, interviewId)).toBeNull();
  });

  it('needs a confirmed profile', async () => {
    const stranger = await createTestUser('stranger');
    expect(await code(startPrep(stranger, { companyName: 'Acme', roleTitle: 'Analyst' }))).toBe(
      'validation',
    );
  });

  it('is erased with the account, and the company’s research stays', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    for (const [name, step] of eraseSteps()) {
      if (name === 'prep') await step({ userId: world.asha } as Parameters<typeof step>[0]);
    }
    expect(await rows('SELECT 1 FROM interview_preps')).toHaveLength(0);
    expect(await rows('SELECT 1 FROM interview_prep_runs')).toHaveLength(0);
    expect(await rows('SELECT 1 FROM company_briefs')).toHaveLength(1);
  });
});

async function outside(userId: number): Promise<number> {
  const { interviewId } = await addOutsideInterview(userId, {
    companyName: 'Harbour Money',
    roleTitle: 'Product Lead',
    startsAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 16),
    durationMinutes: 45,
    format: 'video',
    place: '',
    attendees: 'Dev Sample, head of product',
    note: '',
  });
  return interviewId;
}

describe('starting and starting again', () => {
  it('prepares for an interview added by hand, once', async () => {
    const interviewId = await outside(world.asha);
    const first = await startPrep(world.asha, { interviewId, website: 'harbour.example' });
    const again = await startPrep(world.asha, { interviewId });
    expect(again).toEqual({ prepId: first.prepId, created: false });
    expect(await findPrepIdForInterview(world.asha, interviewId)).toBe(first.prepId);
    const [listed] = await listPreps(world.asha);
    expect(listed).toMatchObject({
      companyId: null,
      companyName: 'Harbour Money',
      roleTitle: 'Product Lead',
    });
    expect(listed?.startsAt).toBeInstanceOf(Date);
  });

  it('makes one pack when asked twice at the same moment', async () => {
    const both = await Promise.all([
      startPrep(world.asha, { roleId: world.roleId }),
      startPrep(world.asha, { roleId: world.roleId }),
    ]);
    expect(both[0].prepId).toBe(both[1].prepId);
    expect(await jobs('prep.research')).toHaveLength(1);
  });

  it('keeps the last pack on the page while a new one is written, and after it fails', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    await work();
    await refreshPrep(world.asha, prepId, { aboutInterview: 'With the founder.' });
    expect((await getPrep(world.asha, prepId))?.status).toBe('writing');
    expect((await getPrep(world.asha, prepId))?.ready).not.toBeNull();
    expect(await code(refreshPrep(world.asha, prepId))).toBe('conflict');
    world.llm.answer('prep.ask', () => {
      throw new LlmError('unavailable', 'down');
    });
    await work();
    const prep = await getPrep(world.asha, prepId);
    expect(prep).toMatchObject({ status: 'failed', aboutInterview: 'With the founder.' });
    expect(prep?.failure).toContain('did not answer');
    expect(prep?.ready).not.toBeNull();
  });

  it('does nothing for a pack deleted while it was being made', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    await deletePrep(world.asha, prepId);
    await work();
    expect(await getPrep(world.asha, prepId)).toBeNull();
    // Nobody was waiting for it any more, so nothing was paid for.
    expect(search.requests).toHaveLength(0);
    // And the same role can be prepared for again.
    expect((await startPrep(world.asha, { roleId: world.roleId })).created).toBe(true);
  });

  it('keeps nothing of what was typed or written once it is deleted', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    await work();
    await deletePrep(world.asha, prepId);
    expect(await rows('SELECT job_text, about_interview, content FROM interview_preps')).toEqual([
      { job_text: '', about_interview: '', content: null },
    ]);
  });

  it('looks once more when one answer is thin about a well covered company', async () => {
    const answer = (task: string, facts: number) => ({
      ...(FIXTURES[task] as object),
      text: Array.from({ length: facts }, (_, n) => `- Fact ${n} about it.[1]`).join('\n'),
    });
    const tasks = Object.keys(FIXTURES).filter((task) => task.startsWith('prep.research.'));
    search = new FakeWebSearch(
      Object.fromEntries(
        tasks.map((task) => [task, answer(task, task.endsWith('people') ? 2 : 12)]),
      ),
    );
    overridePorts({ webSearch: search });
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    expect(search.requests.map((request) => request.task).slice(4)).toEqual([
      'prep.research.people',
    ]);
  });

  it('uses research with a part missing only for a few hours', async () => {
    const { 'prep.research.now': _missing, ...rest } = FIXTURES;
    overridePorts({ webSearch: new FakeWebSearch(rest) });
    await startPrep(world.asha, { roleId: world.roleId });
    await work();
    const [ravi, meera] = [await addCandidate('ravi'), await addCandidate('meera')];
    await startPrep(ravi, { roleId: world.roleId });
    expect(await jobs('prep.research')).toHaveLength(1);
    const later = new Date(Date.now() + 7 * 60 * 60 * 1000);
    await startPrep(meera, { roleId: world.roleId }, { now: later });
    expect(await jobs('prep.research')).toHaveLength(2);
  });

  it('offers another try when the work was lost', async () => {
    const { prepId } = await startPrep(world.asha, { roleId: world.roleId });
    const later = new Date(Date.now() + 41 * 60 * 1000);
    expect(await getPrep(world.asha, prepId, { now: later })).toMatchObject({ status: 'failed' });
    await refreshPrep(world.asha, prepId, {}, { now: later });
    expect(await jobs('prep.research')).toHaveLength(2);
  });

  it('says what one failed search leaves thin, and fails on more', async () => {
    const failing = (...tasks: string[]) =>
      overridePorts({
        webSearch: new FakeWebSearch({
          ...FIXTURES,
          ...Object.fromEntries(tasks.map((task) => [task, new LlmError('unavailable', 'x')])),
        }),
      });
    failing('prep.research.people');
    const one = await startPrep(world.asha, { roleId: world.roleId });
    await work();
    expect((await getPrep(world.asha, one.prepId))?.ready?.brief.gaps[0]).toContain('people');

    failing('prep.research.people', 'prep.research.now');
    const two = await startPrep(world.asha, { companyName: 'Harbour Money', roleTitle: 'Lead' });
    await work();
    expect((await getPrep(world.asha, two.prepId))?.failure).toContain('did not answer');
  });

  it(`stops at ${PREPS_PER_DAY} a day for one person`, async () => {
    for (let n = 0; n < PREPS_PER_DAY; n += 1) {
      await startPrep(world.asha, { companyName: `Company ${n}`, roleTitle: 'Analyst' });
    }
    expect(
      await code(startPrep(world.asha, { companyName: 'One more', roleTitle: 'Analyst' })),
    ).toBe('rate_limited');
  });

  it('stops looking up new companies at the day’s limit, but still reuses', async () => {
    await startPrep(world.asha, { roleId: world.roleId });
    await rows(
      `INSERT INTO company_briefs (company_key, company_name, status)
       SELECT 'k' || n, 'Company ' || n, 'queued' FROM generate_series(1, 9) n`,
    );
    const ravi = await addCandidate('ravi');
    expect(await code(startPrep(ravi, { companyName: 'New Co', roleTitle: 'Analyst' }))).toBe(
      'rate_limited',
    );
    expect(await code(startPrep(ravi, { roleId: world.roleId }))).toBe('ok');
  });

  it.each([
    [{ companyName: ' ', roleTitle: 'Analyst' }],
    [{ companyName: 'Acme', roleTitle: '' }],
    [{ companyName: 'Acme', roleTitle: 'Analyst', website: 'not a site' }],
    [{ companyName: 'Acme', roleTitle: 'Analyst', jobText: 'x'.repeat(20_001) }],
    [{ roleId: -1 }],
    [null],
  ])('refuses %j', async (input) => {
    expect(await code(startPrep(world.asha, input))).toBe('validation');
  });
});

describe('domainOf', () => {
  it.each([
    ['https://www.Example.com/about?x=1', 'example.com'],
    ['example.co.in', 'example.co.in'],
    ['localhost', null],
    ['192.168.1.1', null],
    ['https://user:pw@example.com', 'example.com'],
    ['javascript:alert(1)', null],
  ])('%s is %s', (typed, expected) => {
    expect(domainOf(typed)).toBe(expected);
  });
});
