import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import {
  getOwnBrief,
  getPitch,
  keepTheRest,
  letRolishWrite,
  OWN_SAVES_PER_DAY,
  pasteOwnDraft,
  PITCH_GENERATIONS_PER_DAY,
  requestRecheck,
  retryPitch,
  rewriteAboutTopic,
  runPitchPrepare,
  runPitchRecheck,
  saveDocument,
  setWriterChoice,
  startPitch,
  whatToFixText,
} from '@/modules/pitch';
import type { PitchDraft } from '@/modules/pitch/generate';
import { resetPorts } from '@/ports/registry';
import {
  addCandidate,
  EVIDENCE,
  latestRunId,
  S,
  setUpPitchWorld,
  type PitchWorld,
} from '@/test/pitch';
import { runTool } from './calls';
import { verifyAccessToken, type Access } from './oauth';
import { connect } from './testing';

/** A pitch written by the candidate's own AI: through the tools, and by copy and paste. */

let world: PitchWorld;
let asha: Access;

const accessFor = async (userId: number) =>
  (await verifyAccessToken((await connect(userId, { allowDrafts: true })).access_token)) as Access;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(name: string, args: object, as = asha) {
  const result = await runTool(as, name, args);
  return { ...result, data: result.isError ? null : (JSON.parse(result.text) as Json) };
}

const SOURCE_OF = (quote: string) =>
  quote.startsWith('Own the checkout')
    ? 'job_post'
    : quote.startsWith('helps 12,000')
      ? 'page-0'
      : 'profile';
const evidence = () =>
  Object.entries(EVIDENCE).map(([sentence, quote]) => ({
    sentence: sentence.replace(/^• /, ''),
    sourceId: SOURCE_OF(quote),
    quote,
  }));
function written(change?: (draft: PitchDraft) => void): Record<string, Json> {
  const { idea: _, ...draft } = world.draft(change);
  return { ...draft, evidence: evidence(), companyFacts: [] };
}

async function waiting(userId = world.asha): Promise<number> {
  const { pitchId } = await startPitch(userId, world.roleId, { writer: 'own_ai' });
  await runPitchPrepare(pitchId, await latestRunId(pitchId));
  return pitchId;
}

beforeEach(async () => {
  world = await setUpPitchWorld();
  asha = await accessFor(world.asha);
});
afterEach(() => {
  // The promise of this feature: our own AI is never called for it.
  resetPorts();
  resetConfig();
});
afterAll(closeDb);

describe('through the connection', () => {
  it('writes a whole pitch with no call to our AI', async () => {
    await setWriterChoice(world.asha, 'own_ai');
    const started = await call('start_pitch', { role_id: world.roleId });
    const pitchId = started.data.pitch_id as number;
    expect(started.data.next_step).toContain('get_writing_brief');
    const early = await call('get_writing_brief', { pitch_id: pitchId });
    expect(early.isError).toBe(true);
    expect(early.text).toContain('still reading');

    await runPitchPrepare(pitchId, await latestRunId(pitchId));
    const list = await call('get_writing_brief', {});
    expect(list.data.waiting_for_you).toHaveLength(1);
    const brief = await call('get_writing_brief', { pitch_id: pitchId });
    const ids = brief.data.sources.map((source: Json) => source.source_id);
    expect(ids).toEqual(expect.arrayContaining(['profile', 'job_post']));
    // Whose job it is, and that nobody at Rolish has checked the company.
    expect(brief.data).toMatchObject({
      company_domain: 'tidewater.example',
      company_review: null,
    });
    expect(brief.text).not.toMatch(/Asha|4200000|3600000|@tidewater|@example/);
    expect(brief.text.length).toBeLessThan(45_000);

    const saved = await call('save_pitch_draft', { pitch_id: pitchId, draft: written() });
    expect(saved.data).toMatchObject({ saved: true });
    const pitch = await getPitch(world.asha, pitchId);
    expect(pitch).toMatchObject({ status: 'needs_review', writer: 'own_ai' });
    expect(pitch!.documents!.email.author).toBe('own_ai');
    expect(pitch!.documents!.email.body).toContain(S.result);
    expect(pitch!.claims.every((claim) => claim.checkedBy === 'rule')).toBe(true);
    expect(pitch!.counts.flagged).toBe(0);
    expect(world.llm.requests).toHaveLength(0);
    const { rows } = await getPool().query('SELECT 1 FROM plan_uses');
    expect(rows).toHaveLength(0);
  });

  it('refuses a claim the profile does not hold, and takes the repair', async () => {
    const pitchId = await waiting();
    const lie = 'At Lantern Labs I led a team of 40 and cut checkout drop-off to 9%.';
    const draft = written((one) => (one.email.paragraphs[0] = `${S.who} ${lie}`));
    draft.evidence.push({
      sentence: lie,
      sourceId: 'profile',
      quote: 'Cut checkout drop-off from 31% to 22% in two quarters.',
    });
    const refused = await call('save_pitch_draft', { pitch_id: pitchId, draft });
    expect(refused.data.saved).toBe(false);
    expect(refused.data.to_fix).toHaveLength(1);
    expect(refused.data.to_fix[0]).toMatchObject({ where: 'Email', sentence: lie });
    expect((await getPitch(world.asha, pitchId))!.documents).toBeNull();

    const problems = await call('get_draft_problems', { pitch_id: pitchId });
    expect(problems.data.to_fix[0].nearest.line).toContain('31% to 22%');
    const again = await call('fix_pitch_draft', {
      pitch_id: pitchId,
      fixes: [{ old: lie, new: lie.replace('40', '50') }],
    });
    expect(again.data.saved).toBe(false);
    const fixed = await call('fix_pitch_draft', {
      pitch_id: pitchId,
      fixes: [
        {
          old: lie.replace('40', '50'),
          new: S.result,
          sourceId: 'profile',
          quote: EVIDENCE[S.result],
        },
      ],
    });
    expect(fixed.data.saved).toBe(true);
    expect(world.llm.requests).toHaveLength(0);
  });

  it('never lets a page it read itself vouch for the candidate, and marks the rest', async () => {
    const pitchId = await waiting();
    const news = 'Tidewater Pay opened an office in Kochi last month.';
    const award = 'I won the Kochi design award.';
    const page = {
      id: 'web-1',
      url: 'https://news.example/kochi',
      title: 'Kochi office <script>alert(1)</script>',
      quote: 'Tidewater Pay opened an office in Kochi last month.',
    };
    const draft = written((one) => one.email.paragraphs.splice(1, 0, `${news} ${award}`));
    draft.companyFacts = [page];
    draft.evidence.push(
      { sentence: news, sourceId: 'web-1', quote: page.quote },
      { sentence: award, sourceId: 'web-1', quote: page.quote },
    );
    const first = await call('save_pitch_draft', { pitch_id: pitchId, draft });
    expect(first.data.to_fix.map((one: Json) => one.sentence)).toEqual([award]);
    const next = await call('fix_pitch_draft', {
      pitch_id: pitchId,
      fixes: [{ old: award, new: '' }],
    });
    expect(next.data).toMatchObject({ saved: true });
    expect(next.data.sentences_not_checked).toBeGreaterThan(0);
    const pitch = (await getPitch(world.asha, pitchId))!;
    expect(pitch.ownPages).toEqual([expect.objectContaining({ url: page.url, sentences: [news] })]);
    expect(pitch.documents!.email.blocks.flat().find((unit) => unit.text === news)?.state).toBe(
      'not_checked',
    );

    draft.companyFacts = [{ ...page, url: 'javascript:alert(1)' }];
    const bad = await call('save_pitch_draft', {
      pitch_id: pitchId,
      draft,
      replace_existing: true,
    });
    expect(bad.data.to_fix[0].reason).toContain('https://');
  });

  it('keeps other people’s pitches out of reach', async () => {
    const pitchId = await waiting();
    const other = await accessFor(await addCandidate('ravi'));
    for (const [name, args] of [
      ['get_writing_brief', {}],
      ['get_draft_problems', {}],
      ['save_pitch_draft', { draft: written() }],
      ['fix_pitch_draft', { fixes: [{ old: 'a', new: 'b' }] }],
    ] as const) {
      const result = await call(name, { pitch_id: pitchId, ...args }, other);
      expect(result.isError, name).toBe(true);
      expect(result.text).toContain('not found');
    }
  });

  it('does not write over a draft without a yes, nor over the person’s own words', async () => {
    const pitchId = await waiting();
    await call('save_pitch_draft', { pitch_id: pitchId, draft: written() });
    const again = await call('save_pitch_draft', { pitch_id: pitchId, draft: written() });
    expect(again.text).toContain('already a draft');
    const agreed = { pitch_id: pitchId, draft: written(), replace_existing: true };
    expect((await call('save_pitch_draft', agreed)).data.saved).toBe(true);
    const { email } = (await getPitch(world.asha, pitchId))!.documents!;
    await saveDocument(world.asha, pitchId, 'email', {
      title: email.title,
      body: email.body.replace(S.ask, 'Could we speak on Monday?'),
    });
    expect((await call('save_pitch_draft', agreed)).text).toContain('changed the words');
  });

  it('stops at the limit for 24 hours', async () => {
    const pitchId = await waiting();
    await getPool().query(
      `INSERT INTO pitch_runs (pitch_id, user_id, kind, status)
       SELECT $1, $2, 'own_save', 'done' FROM generate_series(1, $3)`,
      [pitchId, world.asha, OWN_SAVES_PER_DAY],
    );
    const result = await call('save_pitch_draft', { pitch_id: pitchId, draft: written() });
    expect(result.text).toContain('limit');
    await getPool().query(
      `INSERT INTO pitch_runs (pitch_id, user_id, kind, status)
       SELECT $1, $2, 'prepare', 'done' FROM generate_series(1, $3)`,
      [pitchId, world.asha, PITCH_GENERATIONS_PER_DAY],
    );
    await expect(letRolishWrite(world.asha, pitchId)).rejects.toThrow(/limit/);
  });
});

describe('copy and paste', () => {
  it('takes JSON in a code block with words around it', async () => {
    const pitchId = await waiting();
    const { text } = await getOwnBrief(world.asha, pitchId);
    expect(text).toContain('candidate_profile');
    expect(text).not.toContain('Asha');
    const answer = `Here is your pitch.\n\n\`\`\`json\n${JSON.stringify(written(), null, 2)}\n\`\`\`\nGood luck!`;
    expect(await pasteOwnDraft(world.asha, pitchId, answer)).toMatchObject({ isSaved: true });
    expect(world.llm.requests).toHaveLength(0);
  });

  it('says what to fix, takes the fixes, and can keep the rest', async () => {
    const pitchId = await waiting();
    const lie = 'I won three national awards for payments.';
    const draft = written((one) => one.email.paragraphs.splice(1, 0, lie));
    const refused = await pasteOwnDraft(world.asha, pitchId, JSON.stringify(draft));
    if (refused.isSaved) throw new Error('It was not refused.');
    expect(whatToFixText(refused.problems)).toContain(lie);
    const wrong = { fixes: [{ old: lie, new: 'I won two national awards.' }] };
    const still = await pasteOwnDraft(world.asha, pitchId, JSON.stringify(wrong));
    expect(still.isSaved).toBe(false);
    expect(await keepTheRest(world.asha, pitchId)).toMatchObject({ isSaved: true });
    const pitch = (await getPitch(world.asha, pitchId))!;
    expect(pitch.documents!.email.body).not.toContain('awards');
  });

  it('answers with plain words when the paste is no pitch', async () => {
    const pitchId = await waiting();
    const paste = (text: string) => pasteOwnDraft(world.asha, pitchId, text);
    await expect(paste('Sure! What would you like?')).rejects.toThrow(/could not find a pitch/);
    await expect(paste(JSON.stringify(written()).slice(0, 900))).rejects.toThrow(/in the middle/);
    const short = written();
    short.email.paragraphs = ['x'.repeat(1300)];
    const result = await paste(JSON.stringify(short));
    expect(result).toMatchObject({ isSaved: false, isHeld: false });
    if (!result.isSaved) expect(result.problems[0]?.reason).toContain('Email, paragraphs 1');
  });
});

describe('around it', () => {
  it('works while our own drafting is off', async () => {
    process.env.LLM_ADAPTER = 'off';
    resetConfig();
    try {
      const pitchId = await waiting();
      expect((await getPitch(world.asha, pitchId))?.stage).toBe('waiting');
      await expect(letRolishWrite(world.asha, pitchId)).rejects.toThrow(/switched off/);
    } finally {
      process.env.LLM_ADAPTER = 'fake';
    }
  });

  it('checks an edit by rule, with no call to our AI', async () => {
    const pitchId = await waiting();
    await pasteOwnDraft(world.asha, pitchId, JSON.stringify(written()));
    const { email } = (await getPitch(world.asha, pitchId))!.documents!;
    const lie = 'I hired 60 people at Google.';
    await saveDocument(world.asha, pitchId, 'email', {
      title: email.title,
      body: email.body.replace(S.ask, `${lie} ${S.ask}`),
    });
    await requestRecheck(world.asha, pitchId);
    await runPitchRecheck(pitchId, await latestRunId(pitchId));
    const pitch = (await getPitch(world.asha, pitchId))!;
    const states = pitch.documents!.email.blocks.flat();
    expect(states.find((unit) => unit.text === lie)?.state).toBe('flagged');
    expect(states.find((unit) => unit.text === S.result)?.state).toBe('supported');
    expect(world.llm.requests).toHaveLength(0);
  });

  it('waits again for another topic, which the brief then names', async () => {
    const pitchId = await waiting();
    await pasteOwnDraft(world.asha, pitchId, JSON.stringify(written()));
    const { topics: studyTopics } = (await getPitch(world.asha, pitchId))!;
    const other = studyTopics!.weighed.find((_, at) => at !== studyTopics!.picked)!;
    await rewriteAboutTopic(world.asha, pitchId, other.title);
    await runPitchPrepare(pitchId, await latestRunId(pitchId));
    const { text } = await getOwnBrief(world.asha, pitchId);
    expect(text).toContain(`## chosen_topic\n${other.title}`);
    const { topics: _, ...draft } = written();
    await pasteOwnDraft(world.asha, pitchId, JSON.stringify(draft));
    const after = (await getPitch(world.asha, pitchId))!.topics!;
    expect(after.weighed[after.picked]?.title).toBe(other.title);
  });

  it('lets Rolish write it after all, which then counts', async () => {
    const pitchId = await waiting();
    await letRolishWrite(world.asha, pitchId);
    expect(await getPitch(world.asha, pitchId)).toMatchObject({
      writer: 'rolish',
      stage: 'queued',
    });
    await getPool().query(`UPDATE pitches SET status = 'failed' WHERE id = $1`, [pitchId]);
    await retryPitch(world.asha, pitchId, { writer: 'own_ai' });
    expect(await getPitch(world.asha, pitchId)).toMatchObject({ writer: 'own_ai' });
  });
});
