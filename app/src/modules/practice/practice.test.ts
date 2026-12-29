import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { spokenAudio } from '@/modules/notetaker/made-up-audio';
import { saveProfile } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  canPractice,
  correctWords,
  deleteAnswer,
  deletePractice,
  finishPractice,
  getPractice,
  giveAnswer,
  readAgain,
  skipQuestion,
  startPractice,
} from './index';
import { reviewSession } from './jobs';
import { currentTurn, stageOf } from './stage';
import { SESSIONS_PER_DAY, type PracticeSession } from './types';

const STORY =
  'At Lotus Foods the billing line was far too long every evening. I moved two people to the tills and wrote a short list for the new staff. Billing time came down from 12 minutes to 5 minutes, and it stayed there for the whole year after that.';
let llm: FakeLlm;
let asha: number;
let ravi: number;

const start = (input: object = {}, userId = asha) =>
  startPractice(userId, { kind: 'hiring_manager', count: 3, isVoice: false, ...input });
const read = async (id: number) => (await getPractice(asha, id)) as PracticeSession;
const turnOf = async (id: number) => currentTurn(stageOf(await read(id)));
const entry = (number: number, extra: object = {}) => ({
  number,
  answered: 'yes',
  example: 'I moved two people to the tills',
  result: 'Billing time came down from 12 minutes to 5 minutes',
  worked: 'You named what you did yourself.',
  change: 'Say the result first.',
  stronger: [],
  ...extra,
});

beforeEach(async () => {
  await resetDatabase();
  llm = useTestPorts().llm as FakeLlm;
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  await saveProfile(
    asha,
    {
      fullName: 'Asha Rao',
      headline: 'Store Manager',
      experience: [
        {
          company: 'Lotus Foods',
          title: 'Store Manager',
          startYear: 2021,
          isCurrent: true,
          highlights: [{ text: 'Trained 14 new staff in one season.' }],
        },
      ],
      education: [],
      skills: [],
    } as never,
    {},
  );
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a practice interview', () => {
  it('asks, follows up once, is read, and shows only what was really said', async () => {
    const { sessionId } = await start();
    expect((await read(sessionId)).answers).toHaveLength(3);
    const first = await turnOf(sessionId);
    expect(first?.notes.some((note) => note.from === 'resume')).toBe(true);
    // Too thin for a story: one more question, and only one.
    await giveAnswer(asha, sessionId, first?.id as number, { typed: 'I made the store better.' });
    const more = await turnOf(sessionId);
    expect(more).toMatchObject({ isFollowUp: true, position: 1 });
    await giveAnswer(asha, sessionId, more?.id as number, { typed: 'I trained the new staff.' });
    const second = await turnOf(sessionId);
    expect(second).toMatchObject({ isFollowUp: false, position: 2 });
    await giveAnswer(asha, sessionId, second?.id as number, { typed: STORY });
    expect(await turnOf(sessionId)).toMatchObject({ position: 3 });
    await skipQuestion(asha, sessionId, (await turnOf(sessionId))?.id as number);
    expect(await turnOf(sessionId)).toBeNull();
    expect(await finishPractice(asha, sessionId)).toEqual({ isKept: true });

    llm.script({
      answers: [
        entry(1, { example: 'I doubled the sales', result: '' }),
        entry(2, { worked: 'You raised it by 80%.' }),
        entry(3, {
          stronger: [
            {
              text: 'I cut billing time from 12 minutes to 5.',
              from: 'answer',
              quote: 'Billing time came down from 12 minutes to 5 minutes',
            },
            {
              text: 'I also trained 14 new staff.',
              from: 'resume',
              quote: 'Trained 14 new staff in one season.',
            },
            { text: 'I won 3 awards for it.', from: 'answer', quote: 'I won an award' },
            { text: 'Sales grew 40%.', from: 'link', quote: '' },
            {
              text: 'I learned it from Harbour Money.',
              from: 'answer',
              quote: 'I moved two people to the tills',
            },
          ],
        }),
      ],
    });
    await reviewSession(sessionId);
    const done = await read(sessionId);
    expect(done.status).toBe('ready');
    const reviews = done.answers.map((answer) => answer.review);
    expect(reviews[0]?.example).toBe('');
    expect(reviews[1]?.worked).toBe('');
    expect(reviews[2]?.stronger.map((part) => part.from)).toEqual(['answer', 'resume']);
    expect(llm.requests.at(-1)).toMatchObject({ quality: 'fast', task: 'practice.review' });
    expect(JSON.stringify(llm.requests)).not.toContain('Asha');
  });

  it('writes down a recording and stores no sound', async () => {
    const { sessionId } = await start({ isVoice: true });
    llm.hears = true;
    const turn = await turnOf(sessionId);
    await giveAnswer(asha, sessionId, turn?.id as number, {
      bytes: spokenAudio([`1|20|${STORY}`], 24),
      contentType: 'audio/webm;codecs=opus',
      seconds: 24,
    });
    const answer = (await read(sessionId)).answers[0];
    expect(answer).toMatchObject({ body: STORY, isSpoken: true, status: 'answered' });
    expect(answer?.seconds).toBeGreaterThan(5);
  });

  it('keeps the question open when it could not be written down', async () => {
    const { sessionId } = await start({ isVoice: true });
    const turn = await turnOf(sessionId);
    llm.scriptError(new LlmError('unavailable', 'down'));
    await expect(
      giveAnswer(asha, sessionId, turn?.id as number, {
        bytes: spokenAudio([`1|4|${STORY}`], 6),
        contentType: 'audio/webm',
        seconds: 6,
      }),
    ).rejects.toThrow(/still here/);
    expect((await turnOf(sessionId))?.id).toBe(turn?.id);
  });

  it('answers one again, corrects one, deletes one, and a failed reading can be tried again', async () => {
    const { sessionId } = await start({ count: 1 });
    await giveAnswer(asha, sessionId, (await turnOf(sessionId))?.id as number, { typed: STORY });
    await finishPractice(asha, sessionId);
    llm.scriptError(new LlmError('unavailable', 'down'));
    await reviewSession(sessionId);
    expect((await read(sessionId)).status).toBe('failed');
    await readAgain(asha, sessionId);
    llm.script({ answers: [entry(1)] });
    await reviewSession(sessionId);

    const old = (await read(sessionId)).answers[0]?.id as number;
    await giveAnswer(asha, sessionId, old, { typed: `${STORY} And I would do it again.` });
    let now = await read(sessionId);
    expect(now.status).toBe('reviewing');
    expect(now.earlier.map(({ id }) => id)).toEqual([old]);
    llm.script({ answers: [entry(1)] });
    await reviewSession(sessionId);

    now = await read(sessionId);
    await correctWords(asha, sessionId, now.answers[0]?.id as number, 'I moved two people.');
    now = await read(sessionId);
    expect(now.answers[0]).toMatchObject({ isCorrected: true, body: 'I moved two people.' });
    expect(now.answers[0]?.review?.isOld).toBe(true);

    await deleteAnswer(asha, sessionId, now.answers[0]?.id as number);
    const { rows } = await getPool().query('SELECT body, review FROM practice_answers');
    expect(rows).toEqual([
      { body: null, review: null },
      { body: null, review: null },
    ]);
  });

  it('drops a practice with nothing in it, and one that is deleted', async () => {
    const { sessionId } = await start();
    expect(await finishPractice(asha, sessionId)).toEqual({ isKept: false });
    expect(await getPractice(asha, sessionId)).toBeNull();
    const again = await start();
    await deletePractice(asha, again.sessionId);
    expect(await getPractice(asha, again.sessionId)).toBeNull();
  });

  it('is nobody else’s, has a daily limit, and goes with the account', async () => {
    const { sessionId } = await start();
    const turn = await turnOf(sessionId);
    expect(await getPractice(ravi, sessionId)).toBeNull();
    await expect(giveAnswer(ravi, sessionId, turn?.id as number, { typed: 'Hi' })).rejects.toThrow(
      /not found/,
    );
    await expect(finishPractice(ravi, sessionId)).rejects.toThrow(/not found/);
    await expect(deletePractice(ravi, sessionId)).rejects.toThrow(/not found/);
    for (let more = 1; more < SESSIONS_PER_DAY; more += 1) await start();
    expect(await canPractice(asha)).toMatchObject({ isAllowed: false, left: 0 });
    await expect(start()).rejects.toThrow(/last 24 hours/);

    const step = eraseSteps().find(([name]) => name === 'practice')?.[1];
    await step?.({
      userId: asha,
      kind: 'candidate',
      email: null,
      closedAt: new Date(),
      now: new Date(),
    });
    expect((await getPool().query('SELECT 1 FROM practice_answers')).rowCount).toBe(0);
    expect((await getPool().query('SELECT 1 FROM practice_sessions')).rowCount).toBe(0);
  });
});
