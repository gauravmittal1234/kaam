import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { getResumeSettings, saveResumeSettings } from '@/modules/resumes';
import { jobKeys } from '@/modules/resumes/build';
import { LlmError } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import { addCandidate, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import {
  deletePage,
  getPublicFit,
  getPublicFitFile,
  getWork,
  listPages,
  makePage,
  publishPage,
  readAgain,
  recordFitView,
  saveWork,
  takeDownPage,
  type FitWork,
} from './index';
import { READS_PER_DAY, type Edit } from './types';

const POSTING = [
  'Own the checkout that small businesses use to take payments. We pay up to ₹60 lakhs.',
  'What we look for:',
  '• 5+ years in product management',
  '• You work in SQL yourself',
  '• You have improved a checkout funnel',
  '• Event-driven systems with Kafka',
  'Nice to have:',
  '• Experience with UPI Autopay',
].join('\n');
const RESULT = 'Cut checkout drop-off from 31% to 22% in two quarters.';
const REPORT = 'Built the weekly merchant health report used by 40 account managers.';
const BROWSER = 'Mozilla/5.0 (Macintosh) Safari/605';

let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld({ posting: POSTING });
  world.llm.answer('fit.read', (request) => {
    const person = request.data?.find(({ label }) => label === 'person')?.text ?? '';
    const line = (part: string) =>
      Number([...person.matchAll(/\[(\d+)\] ([^\n;]*)/g)].find((m) => m[2]?.includes(part))?.[1]);
    return {
      asks: [
        { ask: 'work in SQL yourself', must: true, lines: [line(REPORT)], fit: 'part' },
        { ask: 'improved a checkout funnel', must: true, lines: [line(RESULT)], fit: 'full' },
        { ask: 'Event-driven systems with Kafka', must: true, lines: [], fit: 'none' },
        { ask: 'UPI Autopay', must: false, lines: [], fit: 'none' },
        { ask: 'Won a national award', must: true, lines: [line(RESULT)], fit: 'full' },
      ],
    };
  });
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const work = async (pageId: number) => (await getWork(world.asha, pageId)) as FitWork;
const make = async () => (await makePage(world.asha, world.roleId)).pageId;
async function change(pageId: number, edit: (draft: Edit) => Edit) {
  const { draft } = await work(pageId);
  await saveWork(world.asha, pageId, edit(structuredClone(draft)));
}
async function live(pageId: number) {
  const token = (await publishPage(world.asha, pageId)).url.split('/').at(-1) as string;
  return token;
}
const calls = () => world.llm.requests.filter(({ task }) => task === 'fit.read').length;

describe('making a page', () => {
  it('keeps the words of the posting and drops what is not in it', async () => {
    const pageId = await make();
    const { draft } = await work(pageId);
    expect(draft.asks.map(({ text, answer }) => [text, answer])).toEqual([
      ['work in SQL yourself', 'partly'],
      ['improved a checkout funnel', 'proven'],
      ['Event-driven systems with Kafka', 'gap'],
      ['UPI Autopay', 'gap'],
    ]);
    expect(draft.contact).toEqual({ email: false, phone: false, city: false, links: false });
  });

  it('is one page for a job, read once, and read again only when something changed', async () => {
    const pageId = await make();
    expect(await make()).toBe(pageId);
    await readAgain(world.asha, pageId);
    expect(calls()).toBe(1);
    const settings = await getResumeSettings(world.asha);
    await saveResumeSettings(world.asha, {
      ...settings,
      sections: { ...settings.sections, skills: false },
    });
    expect((await work(pageId)).state.isOldReading).toBe(true);
    await change(pageId, (draft) => {
      draft.asks[2]!.note = 'I have used Redis streams.';
      return draft;
    });
    await readAgain(world.asha, pageId);
    expect(calls()).toBe(2);
    const after = await work(pageId);
    expect(after.state.isOldReading).toBe(false);
    expect(after.draft.asks[2]?.note).toBe('I have used Redis streams.');
  });

  it('is made by rule when the AI fails, and when the day is used up', async () => {
    world.llm.answer('fit.read', () => {
      throw new LlmError('unavailable', 'down');
    });
    const { draft } = await work(await make());
    expect(draft.asks.map(({ text }) => text)).toContain('Event-driven systems with Kafka');
    expect(draft.asks.find(({ text }) => /Kafka/.test(text))?.answer).toBe('gap');

    const other = await addCandidate('other');
    await getPool().query(
      'INSERT INTO fit_runs (user_id, created_at) SELECT $1, now() FROM generate_series(1, $2)',
      [other, READS_PER_DAY],
    );
    const before = calls();
    await makePage(other, world.roleId);
    expect(calls()).toBe(before);
  });
});

describe('what the candidate may change', () => {
  it('takes only their own lines, and a must-have cannot be left off', async () => {
    const pageId = await make();
    await change(pageId, (draft) => {
      draft.asks[0]!.isOff = true;
      draft.asks[0]!.proofs = ['j:nothing.of.theirs'];
      draft.asks[3]!.isOff = true;
      return { ...draft, asks: draft.asks.reverse() };
    });
    const { asks } = (await work(pageId)).draft;
    const sql = asks.find(({ text }) => /SQL/.test(text));
    expect(sql).toMatchObject({ isOff: false, proofs: [] });
    expect(asks[0]).toMatchObject({ text: 'UPI Autopay', isOff: true });
    const page = (await getPublicFit(await live(pageId)))!.page;
    expect(page.isShort).toBe(true);
    expect(page.asks.map(({ text }) => text)).not.toContain('UPI Autopay');
    // Chosen as "in part" with nothing behind it: it is told as the gap it is.
    expect(page.asks.find(({ text }) => /SQL/.test(text))?.answer).toBe('gap');
  });

  it('is nobody else’s to read, change, publish or remove', async () => {
    const pageId = await make();
    const other = await addCandidate('other');
    const { draft } = await work(pageId);
    expect(await getWork(other, pageId)).toBeNull();
    for (const attempt of [
      () => saveWork(other, pageId, draft),
      () => publishPage(other, pageId),
      () => takeDownPage(other, pageId),
      () => deletePage(other, pageId),
      () => readAgain(other, pageId),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
  });
});

describe('the public page', () => {
  it('holds no pay, score, id, or anything they hid or did not tick', async () => {
    const settings = await getResumeSettings(world.asha);
    await saveResumeSettings(world.asha, {
      ...settings,
      contact: { ...settings.contact, email: 'asha@private.example', phone: '+91 98000 00000' },
    });
    const pageId = await make();
    const found = (await getPublicFit(await live(pageId)))!;
    const said = JSON.stringify(found);
    for (const secret of [
      '4200000',
      '3600000',
      '60 lakhs',
      'private.example',
      '98000',
      'userId',
      'roleId',
      'score',
    ]) {
      expect(said).not.toContain(secret);
    }
    expect(Object.keys(found).sort()).toEqual(['casePath', 'hasFile', 'logos', 'page']);
    // Only names already on the page have a logo beside them.
    expect(found.logos).toEqual({});
    expect(Object.keys(found.page).sort()).toEqual(
      'asks companyName contact headline isShort name places roleTitle'.split(' '),
    );
    expect(found.casePath).toBeNull();
  });

  it('leaves out a hidden job, as a proof too', async () => {
    const pageId = await make();
    const { source } = await work(pageId);
    const settings = await getResumeSettings(world.asha);
    await saveResumeSettings(world.asha, {
      ...settings,
      hiddenJobs: [jobKeys(source.experience)[1]!.key],
    });
    const said = JSON.stringify(await getPublicFit(await live(pageId)));
    expect(said).not.toContain('Paperboat');
    expect(said).not.toContain(REPORT);
  });

  it('is a copy: a later change shows only after it is published again', async () => {
    const pageId = await make();
    const token = await live(pageId);
    expect((await work(pageId)).state.isBehind).toBe(false);
    await change(pageId, (draft) => {
      draft.asks[2]!.note = 'I have used Redis streams.';
      return draft;
    });
    expect((await work(pageId)).state.isBehind).toBe(true);
    expect(JSON.stringify(await getPublicFit(token))).not.toContain('Redis streams');
    expect(await live(pageId)).toBe(token);
    expect(JSON.stringify(await getPublicFit(token))).toContain('Redis streams');
  });

  it('stays up when the job closes or is removed, and goes when taken down', async () => {
    const pageId = await make();
    await change(pageId, (draft) => ({ ...draft, showsFile: true }));
    const token = await live(pageId);
    expect((await getPublicFitFile(token))?.bytes.length).toBeGreaterThan(500);
    for (const table of ['role_locations', 'role_matches']) {
      await getPool().query(`DELETE FROM ${table} WHERE role_id = $1`, [world.roleId]);
    }
    await getPool().query('DELETE FROM roles WHERE id = $1', [world.roleId]);
    expect((await getPublicFit(token))?.page.roleTitle).toBe('Senior Product Manager, Checkout');
    expect((await work(pageId)).state).toMatchObject({ jobHref: null, isJobOpen: false });
    await takeDownPage(world.asha, pageId);
    expect(await getPublicFit(token)).toBeNull();
    expect(await getPublicFitFile(token)).toBeNull();
    expect(await getPublicFit('../../etc')).toBeNull();
  });

  it('counts an opening once a minute, and never the owner or a program', async () => {
    const pageId = await make();
    const token = await live(pageId);
    const now = new Date();
    const open = (viewerUserId: number | null, userAgent = BROWSER, at = now) =>
      recordFitView(token, { viewerUserId, userAgent, now: at });
    expect(await open(world.asha)).toBe(false);
    expect(await open(null, 'Slackbot-LinkExpanding 1.0')).toBe(false);
    expect(await open(null)).toBe(true);
    expect(await open(null)).toBe(false);
    expect((await listPages(world.asha))[0]).toMatchObject({ isLive: true, views: 1 });
  });
});

it('goes with the account: pages, views, runs and files', async () => {
  const pageId = await make();
  await change(pageId, (draft) => ({ ...draft, showsFile: true }));
  const token = await live(pageId);
  await recordFitView(token, { viewerUserId: null, userAgent: BROWSER });
  await eraseSteps().find(([name]) => name === 'fit')?.[1]({
    userId: world.asha,
    kind: 'candidate',
    email: null,
    closedAt: new Date(),
    now: new Date(),
  });
  for (const table of ['fit_pages', 'fit_page_views', 'fit_runs']) {
    expect((await getPool().query(`SELECT 1 FROM ${table}`)).rowCount).toBe(0);
  }
  expect(await getPublicFit(token)).toBeNull();
});
