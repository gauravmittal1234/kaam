import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { closeDb, getPool } from '@/lib/db';
import { LlmError } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from '@/test/fixtures/resume';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  draftSources,
  draftToInput,
  getConfirmedProfile,
  getConfirmedResumeText,
  listConfirmedCandidateIds,
  profileToForm,
  saveCheckProgress,
  saveProfile,
} from './profile';
import type { CheckAnswers } from './checks';
import { getOnboardingState, parseResumeFile, submitResumeText } from './resume';
import type { ProfileInput, ResumeDraft } from './types';

const pool = getPool();
let llm: FakeLlm;
let storage: MemoryStorage;
let userId: number;

beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  userId = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

async function parsedResume(
  forUser = userId,
  reading = FICTIONAL_AI_RESUME,
): Promise<{ resumeFileId: number; draft: ResumeDraft }> {
  const { resumeFileId } = await submitResumeText(forUser, FICTIONAL_RESUME_TEXT);
  llm.script(reading);
  await parseResumeFile(resumeFileId);
  const state = await getOnboardingState(forUser);
  if (state.stage !== 'review') throw new Error(`stage was ${state.stage}`);
  return { resumeFileId, draft: state.draft };
}

const count = async (table: string, where = 'deleted_at IS NULL') =>
  (
    (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`)).rows[0] as {
      n: number;
    }
  ).n;

describe('before the candidate confirms', () => {
  it('nothing the AI read is available to anyone else in the app', async () => {
    await parsedResume();
    expect(await getConfirmedProfile(userId)).toBeNull();
    expect(await getConfirmedResumeText(userId)).toBeNull();
    for (const table of ['candidate_profiles', 'experience_entries', 'candidate_skills']) {
      expect(await count(table, 'true')).toBe(0);
    }
  });
});

describe('confirming a profile read from a resume', () => {
  it('saves every section, marks unchanged items as from the resume and keeps their quotes', async () => {
    const { resumeFileId, draft } = await parsedResume();
    const saved = await saveProfile(userId, draftToInput(draft), {
      fromResumeFileId: resumeFileId,
    });

    expect(saved).toMatchObject({
      userId,
      fullName: 'Asha Sample',
      headline: 'Senior Product Manager',
      location: 'Bengaluru',
      resumeFileId,
    });
    expect(saved.experience.map((entry) => [entry.company, entry.title, entry.origin])).toEqual([
      ['Lantern Labs (fictional)', 'Senior Product Manager', 'resume'],
      ['Paperboat Systems (fictional)', 'Product Analyst', 'resume'],
    ]);
    expect(saved.experience[0]).toMatchObject({
      startYear: 2022,
      startMonth: 1,
      endYear: null,
      isCurrent: true,
      sourceQuote: 'Lantern Labs (fictional) - Senior Product Manager, Jan 2022 to now, Bengaluru',
    });
    expect(saved.experience[0]?.highlights).toMatchObject([
      {
        text: 'Cut checkout drop-off from 31% to 22% in two quarters.',
        origin: 'resume',
        sourceQuote: 'Cut checkout drop-off from 31% to 22% in two quarters.',
      },
      { text: 'Led a team of 6 across design and engineering.', origin: 'resume' },
    ]);
    expect(saved.education).toMatchObject([
      { institution: 'Example Institute of Technology', degree: 'B.Tech', origin: 'resume' },
    ]);
    expect(saved.skills.map((skill) => skill.name)).toEqual([
      'SQL',
      'Experiment design',
      'Pricing',
    ]);

    expect(await getConfirmedProfile(userId)).toEqual(saved);
    expect(await getConfirmedResumeText(userId)).toBe(FICTIONAL_RESUME_TEXT);
    expect(await getOnboardingState(userId)).toEqual({ stage: 'start', hasProfile: true });
    // The name shown in the top bar follows the confirmed profile.
    const user = await pool.query('SELECT display_name FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ display_name: 'Asha Sample' });
    const audit = await pool.query(
      `SELECT detail FROM audit_logs WHERE action = 'profile.confirmed'`,
    );
    expect(audit.rows).toHaveLength(1);
    expect(JSON.stringify(audit.rows)).not.toContain('Asha');
  });

  it('marks what the candidate changed or added as their own', async () => {
    const { resumeFileId, draft } = await parsedResume();
    const input = draftToInput(draft);
    const first = input.experience?.[0] as NonNullable<ProfileInput['experience']>[number];
    (first.highlights as { ref?: string | null; text: string }[])[0] = {
      ref: 'exp-0-0',
      text: 'Cut checkout drop-off by nine points.',
    };
    first.highlights?.push({ text: 'Mentored two associate PMs.' });
    input.skills?.push({ name: 'Roadmapping' });
    input.education = [];
    input.headline = 'Product leader';

    const saved = await saveProfile(userId, input, { fromResumeFileId: resumeFileId });
    expect(saved.headline).toBe('Product leader');
    expect(saved.experience[0]?.origin).toBe('resume');
    expect(saved.experience[0]?.highlights).toMatchObject([
      {
        text: 'Cut checkout drop-off by nine points.',
        origin: 'candidate',
        sourceQuote: 'Cut checkout drop-off from 31% to 22% in two quarters.',
      },
      { origin: 'resume' },
      { text: 'Mentored two associate PMs.', origin: 'candidate', sourceQuote: null },
    ]);
    expect(saved.education).toEqual([]);
    expect(saved.skills.at(-1)).toMatchObject({
      name: 'Roadmapping',
      origin: 'candidate',
      sourceQuote: null,
    });
  });

  it('does not let a made-up or reused reference borrow a resume quote', async () => {
    const { resumeFileId, draft } = await parsedResume();
    const input = draftToInput(draft);
    input.skills = [
      { ref: 'skill-0', name: 'SQL' },
      { ref: 'skill-0', name: 'SQL again' },
      { ref: 'skill-999', name: 'Invented' },
      { ref: 'exp-0', name: 'Wrong kind' },
    ];
    const saved = await saveProfile(userId, input, { fromResumeFileId: resumeFileId });
    expect(saved.skills.map((skill) => [skill.name, skill.origin, skill.sourceQuote])).toEqual([
      ['SQL', 'resume', 'Skills: SQL, Experiment design, Pricing'],
      ['SQL again', 'candidate', null],
      ['Invented', 'candidate', null],
      ['Wrong kind', 'candidate', null],
    ]);
  });

  it('refuses another person\u2019s resume, and one that was not read successfully', async () => {
    const other = await createTestUser('ravi');
    const theirs = await parsedResume(other);
    await expect(
      saveProfile(userId, draftToInput(theirs.draft), { fromResumeFileId: theirs.resumeFileId }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await getConfirmedProfile(userId)).toBeNull();
    expect(await getOnboardingState(other)).toMatchObject({ stage: 'review' });

    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.scriptError(new LlmError('timeout', 'slow'));
    await parseResumeFile(resumeFileId);
    await expect(
      saveProfile(userId, { fullName: 'Asha Sample' }, { fromResumeFileId: resumeFileId }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refuses a resume that was already confirmed', async () => {
    const { resumeFileId, draft } = await parsedResume();
    await saveProfile(userId, draftToInput(draft), { fromResumeFileId: resumeFileId });
    await expect(
      saveProfile(userId, draftToInput(draft), { fromResumeFileId: resumeFileId }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('explains what is wrong with invalid input in plain words', async () => {
    const { resumeFileId, draft } = await parsedResume();
    await expect(
      saveProfile(
        userId,
        { ...draftToInput(draft), fullName: '  ' },
        { fromResumeFileId: resumeFileId },
      ),
    ).rejects.toMatchObject({ code: 'validation', message: 'Your name is needed.' });
    await expect(
      saveProfile(
        userId,
        {
          fullName: 'Asha Sample',
          experience: [{ company: 'A (fictional)', title: 'PM', startYear: 2022, endYear: 2020 }],
        },
        {},
      ),
    ).rejects.toMatchObject({ code: 'validation', message: 'A job cannot end before it starts.' });
    expect(await getConfirmedProfile(userId)).toBeNull();
  });
});

describe('typing a profile in by hand', () => {
  it('creates a confirmed profile with no resume, and clears a resume that could not be read', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.scriptError(new LlmError('unavailable', 'down'));
    await parseResumeFile(resumeFileId);

    const saved = await saveProfile(
      userId,
      {
        fullName: 'Asha Sample',
        experience: [
          { company: 'Lantern Labs (fictional)', title: 'PM', isCurrent: true, endYear: 2024 },
        ],
        skills: [{ name: 'SQL' }, { name: 'sql' }, { name: 'Pricing' }],
      },
      {},
    );
    expect(saved.resumeFileId).toBeNull();
    expect(saved.experience[0]).toMatchObject({
      origin: 'candidate',
      isCurrent: true,
      endYear: null,
    });
    expect(saved.skills.map((skill) => skill.name)).toEqual(['SQL', 'Pricing']);
    expect(await getConfirmedResumeText(userId)).toBeNull();
    expect(await getOnboardingState(userId)).toEqual({ stage: 'start', hasProfile: true });
    expect(storage.files.size).toBe(0);
  });
});

describe('editing a confirmed profile', () => {
  it('keeps the origin of untouched items, marks edits, and retires the old rows', async () => {
    const { resumeFileId, draft } = await parsedResume();
    const first = await saveProfile(userId, draftToInput(draft), {
      fromResumeFileId: resumeFileId,
    });

    const next = await saveProfile(
      userId,
      {
        fullName: first.fullName,
        headline: first.headline,
        location: 'Pune',
        summary: first.summary,
        experience: first.experience.map((entry, index) => ({
          ...entry,
          ref: `exp-${entry.id}`,
          title: index === 1 ? 'Senior Product Analyst' : entry.title,
          highlights: entry.highlights.map((highlight) => ({
            ref: `hl-${highlight.id}`,
            text: highlight.text,
          })),
        })),
        education: first.education.map((entry) => ({ ...entry, ref: `edu-${entry.id}` })),
        skills: first.skills
          .slice(0, 2)
          .map((skill) => ({ ref: `skill-${skill.id}`, name: skill.name })),
      },
      {},
    );

    expect(next.location).toBe('Pune');
    expect(next.resumeFileId).toBe(resumeFileId);
    expect(next.confirmedAt).toEqual(first.confirmedAt);
    expect(next.experience.map((entry) => entry.origin)).toEqual(['resume', 'candidate']);
    expect(next.experience[1]?.sourceQuote).toBe(first.experience[1]?.sourceQuote);
    expect(next.experience[1]?.highlights[0]?.origin).toBe('resume');
    expect(next.education[0]?.origin).toBe('resume');
    expect(next.skills.map((skill) => [skill.name, skill.origin])).toEqual([
      ['SQL', 'resume'],
      ['Experiment design', 'resume'],
    ]);
    expect(await count('candidate_skills')).toBe(2);
    expect(await count('candidate_skills', 'deleted_at IS NOT NULL')).toBe(3);
    expect(await count('candidate_profiles')).toBe(1);
    expect(await count('audit_logs', `action = 'profile.updated'`)).toBe(1);
  });

  it('cannot use references to another person\u2019s items', async () => {
    const other = await createTestUser('ravi');
    const theirs = await parsedResume(other);
    const their = await saveProfile(other, draftToInput(theirs.draft), {
      fromResumeFileId: theirs.resumeFileId,
    });
    await saveProfile(userId, { fullName: 'Asha Sample' }, {});
    const mine = await saveProfile(
      userId,
      { fullName: 'Asha Sample', skills: [{ ref: `skill-${their.skills[0]?.id}`, name: 'SQL' }] },
      {},
    );
    expect(mine.skills[0]).toMatchObject({ origin: 'candidate', sourceQuote: null });
    expect((await getConfirmedProfile(other))?.skills).toHaveLength(3);
  });
});

describe('what the form is given', () => {
  it('for a draft: every item keyed to its resume quote, or flagged when none was found', async () => {
    const { draft } = await parsedResume();
    const flagged: ResumeDraft = {
      ...draft,
      skills: [...draft.skills, { key: 'skill-9', name: 'Juggling', source: null }],
    };
    const sources = draftSources(flagged);
    expect(sources.fullName).toBe('Asha Sample');
    expect(sources['exp-0']).toContain('Lantern Labs');
    expect(sources['exp-0-0']).toEqual(draft.experience[0]!.highlights[0]!.source);
    expect(sources['edu-0']).toContain('Example Institute of Technology');
    expect(sources['skill-0']).toContain('SQL');
    // From the resume, but its place could not be found: shown as a warning.
    expect(sources['skill-9']).toBeNull();
    // Nothing was read for this field at all: no source line.
    expect('summary' in sources).toBe(draft.summary !== null);
  });

  it('for a saved profile: references to the saved rows, with quotes only on resume items', async () => {
    const { resumeFileId, draft } = await parsedResume();
    const input = draftToInput(draft);
    input.skills = [...(input.skills ?? []), { name: 'Storytelling' }];
    await saveProfile(userId, input, { fromResumeFileId: resumeFileId });
    const profile = (await getConfirmedProfile(userId))!;

    const { input: form, sources } = profileToForm(profile);
    expect(form.fullName).toBe('Asha Sample');
    const job = profile.experience[0]!;
    expect(form.experience![0]).toMatchObject({ ref: `exp-${job.id}`, company: job.company });
    expect(form.experience![0]!.highlights![0]!.ref).toBe(`hl-${job.highlights[0]!.id}`);
    expect(sources[`exp-${job.id}`]).toBe(job.sourceQuote);
    expect(sources[`hl-${job.highlights[0]!.id}`]).toBe(job.highlights[0]!.sourceQuote);
    expect(sources[`edu-${profile.education[0]!.id}`]).toBe(profile.education[0]!.sourceQuote);
    const own = profile.skills.find((skill) => skill.name === 'Storytelling')!;
    expect(own.origin).toBe('candidate');
    expect(`skill-${own.id}` in sources).toBe(false);

    // Saving the form back unchanged keeps every origin.
    await saveProfile(userId, form, {});
    const again = (await getConfirmedProfile(userId))!;
    expect(again.experience.map((entry) => entry.origin)).toEqual(
      profile.experience.map((entry) => entry.origin),
    );
    expect(again.skills.map((skill) => [skill.name, skill.origin])).toEqual(
      profile.skills.map((skill) => [skill.name, skill.origin]),
    );
  });
});

describe('listConfirmedCandidateIds', () => {
  it('lists only candidates whose profile is confirmed', async () => {
    const other = await createTestUser('ravi');
    await parsedResume(other);
    expect(await listConfirmedCandidateIds()).toEqual([]);
    await saveProfile(userId, { fullName: 'Asha Sample' }, {});
    expect(await listConfirmedCandidateIds()).toEqual([userId]);
  });
});

describe('lines that were not found in the resume', () => {
  /** The headline, the second job, one line of the first and a skill are nowhere in its words. */
  const DOUBTFUL = (() => {
    const reading = structuredClone(FICTIONAL_AI_RESUME);
    const lost = 'not in the resume at all';
    reading.headline = { value: 'Vice President', source: lost };
    reading.experience[0]!.highlights[0] = { text: 'Doubled revenue in a week.', source: lost };
    reading.experience[1]!.source = lost;
    reading.skills.push({ name: 'Juggling', source: lost });
    return reading;
  })();
  const everything = async () => JSON.stringify(await getConfirmedProfile(userId));

  it('are not saved while they are unchecked, whatever the screen sends', async () => {
    const { resumeFileId, draft } = await parsedResume(userId, DOUBTFUL);
    const input = draftToInput(draft);
    const save = (check?: Parameters<typeof saveProfile>[2]['check']) =>
      saveProfile(userId, input, { fromResumeFileId: resumeFileId, ...(check ? { check } : {}) });

    await expect(save()).rejects.toThrow('4 lines are still to be checked.');
    await expect(
      save({ answers: { headline: 'right', 'exp-0-0': 'out', 'exp-1': 'right' } }),
    ).rejects.toThrow('One line is still to be checked.');
    expect(await getConfirmedProfile(userId)).toBeNull();
    expect((await getOnboardingState(userId)).stage).toBe('review');
  });

  it('are left out when the person says so, a job with all that is under it', async () => {
    const { resumeFileId, draft } = await parsedResume(userId, DOUBTFUL);
    const saved = await saveProfile(userId, draftToInput(draft), {
      fromResumeFileId: resumeFileId,
      check: { answers: { headline: 'out' }, isRestLeftOut: true },
    });
    expect(saved.headline).toBeNull();
    expect(saved.experience).toHaveLength(1);
    expect(saved.experience[0]?.highlights.length).toBe(draft.experience[0]!.highlights.length - 1);
    expect(saved.skills.map((skill) => skill.name)).toEqual([
      'SQL',
      'Experiment design',
      'Pricing',
    ]);
    for (const gone of [
      'Vice President',
      'Doubled revenue',
      'Juggling',
      draft.experience[1]!.company,
    ])
      expect(await everything()).not.toContain(gone);
  });

  it('are saved when the person says they are right, or writes them anew', async () => {
    const { resumeFileId, draft } = await parsedResume(userId, DOUBTFUL);
    const input = draftToInput(draft);
    input.headline = 'Senior Product Manager';
    input.experience![0]!.highlights![0]!.text = 'Doubled sign-ups in a year.';
    const saved = await saveProfile(userId, input, {
      fromResumeFileId: resumeFileId,
      check: { answers: { 'exp-1': 'right', 'skill-3': 'right' } },
    });
    expect(saved.headline).toBe('Senior Product Manager');
    expect(saved.experience).toHaveLength(2);
    expect(saved.experience[0]?.highlights[0]).toMatchObject({
      text: 'Doubled sign-ups in a year.',
      origin: 'candidate',
    });
    expect(saved.skills.map((skill) => skill.name)).toContain('Juggling');
  });

  it('never leave out the name: it has to be confirmed or changed', async () => {
    const reading = structuredClone(FICTIONAL_AI_RESUME);
    reading.fullName = { value: 'Asha S', source: 'nowhere' };
    const { resumeFileId, draft } = await parsedResume(userId, reading);
    for (const answers of [{}, { fullName: 'out' }] as CheckAnswers[])
      await expect(
        saveProfile(userId, draftToInput(draft), {
          fromResumeFileId: resumeFileId,
          check: { answers, isRestLeftOut: true },
        }),
      ).rejects.toThrow('Check your name first');
    const saved = await saveProfile(
      userId,
      { ...draftToInput(draft), fullName: 'Asha Sample' },
      { fromResumeFileId: resumeFileId },
    );
    expect(saved.fullName).toBe('Asha Sample');
  });

  it('keep their answers when the person leaves and comes back', async () => {
    const { resumeFileId, draft } = await parsedResume(userId, DOUBTFUL);
    const input = { ...draftToInput(draft), location: '', headline: 'Half a hea' };
    const progress = { answers: { 'exp-1': 'right', 'exp-0-0': 'out' }, input };
    await saveCheckProgress(userId, resumeFileId, progress);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'review', draft, progress });
    expect(await getConfirmedProfile(userId)).toBeNull();

    const other = await createTestUser('ravi');
    await expect(saveCheckProgress(other, resumeFileId, progress)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      saveCheckProgress(userId, resumeFileId, { ...progress, answers: { x: 'maybe' } }),
    ).rejects.toMatchObject({ code: 'validation' });
    // Once confirmed there is nothing left to answer.
    await saveProfile(userId, draftToInput(draft), {
      fromResumeFileId: resumeFileId,
      check: { answers: {}, isRestLeftOut: true },
    });
    await expect(saveCheckProgress(userId, resumeFileId, progress)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('that were confirmed before this rule stay in the profile, and through an edit', async () => {
    const { resumeFileId, draft } = await parsedResume(userId, DOUBTFUL);
    await saveProfile(userId, draftToInput(draft), {
      fromResumeFileId: resumeFileId,
      check: {
        answers: { headline: 'right', 'exp-0-0': 'right', 'exp-1': 'right', 'skill-3': 'right' },
      },
    });
    const before = (await getConfirmedProfile(userId))!;
    const { input } = profileToForm(before);
    const after = await saveProfile(userId, { ...input, headline: 'Product lead' }, {});
    expect(after.experience.map((job) => job.highlights.length)).toEqual(
      before.experience.map((job) => job.highlights.length),
    );
    expect(after.skills.map((skill) => skill.name)).toContain('Juggling');
  });
});
