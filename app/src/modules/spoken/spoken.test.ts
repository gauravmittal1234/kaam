import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { spokenAudio } from '@/modules/notetaker/made-up-audio';
import { getConfirmedProfile, saveProfile } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { SETS_PER_DAY, type QuestionId } from './questions';
import {
  confirmSpoken,
  dropSpoken,
  getSpokenState,
  retrySpoken,
  sendAnswers,
  type GivenAnswer,
} from './sets';
import type { AiSpoken } from './types';
import { overdueSoundQueue, runSpokenUpkeep } from './upkeep';
import { writeUp } from './write';

const MINUTE = 60_000;
let llm: FakeLlm;
let storage: MemoryStorage;
let asha: number;

const spoken = (question: QuestionId, words: string): GivenAnswer => ({
  question,
  bytes: spokenAudio([`1|4|${words}`], 6),
  contentType: 'audio/webm;codecs=opus',
  seconds: 6,
});
const send = (answers: GivenAnswer[], clientKey: string = randomUUID(), now?: Date) =>
  sendAnswers(asha, { clientKey, answers }, { now });
const NOW = 'I am a store manager at Lotus Foods';
const BETTER = 'I trained the new staff';
const WRITTEN: AiSpoken = {
  headline: { value: 'Store Manager, Lotus Foods', source: NOW },
  location: null,
  next: null,
  jobs: [
    {
      company: 'Lotus Foods',
      title: 'Store Manager',
      location: null,
      startYear: null,
      startMonth: null,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      source: NOW,
      lines: [{ text: 'Trained the new staff', source: BETTER }],
    },
  ],
  loose: [],
  studies: [],
  skills: [],
};
const CONFIRMED = {
  seenAt: null,
  fullName: 'Asha Rao',
  headline: 'Store Manager',
  location: null,
  next: null,
  jobs: [
    {
      into: null,
      company: 'Lotus Foods',
      title: 'Store Manager',
      location: null,
      startYear: null,
      startMonth: null,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      lines: ['Trained the new staff'],
    },
  ],
  studies: [],
  skills: [],
};
const everythingStored = async () => {
  const { rows } = await getPool().query(
    `SELECT s.status, s.draft, a.body, a.storage_key FROM spoken_sets s
     LEFT JOIN spoken_answers a ON a.spoken_set_id = s.id`,
  );
  return JSON.stringify(rows);
};
const asks = (kind: string) => llm.requests.filter((request) => request.kind === kind);

beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  llm.hears = true;
  llm.answer('spoken.write', () => WRITTEN);
  asha = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('from sound to lines', () => {
  it('hears all answers in one call, writes them up in one more, and keeps no sound', async () => {
    const { setId } = await send([
      spoken('now', NOW),
      spoken('better', BETTER),
      { question: 'tools', typed: 'Tally' },
    ]);
    expect(storage.files.size).toBe(2);
    let filesWhileWriting = -1;
    llm.answer('spoken.write', () => {
      filesWhileWriting = storage.files.size;
      return WRITTEN;
    });
    await writeUp(setId);
    expect(filesWhileWriting).toBe(0);
    expect(asks('audio')).toHaveLength(1);
    expect(asks('audio')[0]).toMatchObject({ recordings: ['now', 'better'] });
    expect(asks('structured')).toHaveLength(1);
    const state = await getSpokenState(asha);
    expect(state).toMatchObject({
      stage: 'ready',
      draft: { jobs: [{ lines: [{ said: { question: 'better', quote: BETTER } }] }] },
      answers: [
        { question: 'now', text: NOW },
        { question: 'better', text: BETTER },
        { question: 'tools', text: 'Tally', isSpoken: false },
      ],
    });
    expect(await getConfirmedProfile(asha)).toBeNull();
  });

  it('does not listen when everything was typed', async () => {
    const { setId } = await send([
      { question: 'now', typed: NOW },
      { question: 'better', typed: BETTER },
      { question: 'next', typed: '  ' },
    ]);
    await writeUp(setId);
    expect(asks('audio')).toHaveLength(0);
    expect((await getSpokenState(asha)).stage).toBe('ready');
  });

  it('never sends a silent recording on, and says so', async () => {
    const { setId } = await send([
      {
        question: 'now',
        bytes: spokenAudio([], 6),
        contentType: 'audio/webm',
        seconds: 6,
      },
    ]);
    await writeUp(setId);
    expect(llm.requests).toHaveLength(0);
    expect(storage.files.size).toBe(0);
    expect(await getSpokenState(asha)).toMatchObject({ stage: 'failed', failure: 'silent' });
  });

  it('passes on the recording of a browser whose format it cannot open', async () => {
    const { setId } = await send([
      { question: 'now', bytes: fakeAudio('mp4'), contentType: 'audio/mp4', seconds: 9 },
    ]);
    llm.script({ now: { text: NOW, segments: [{ startSeconds: 0, endSeconds: 2, text: NOW }] } });
    await writeUp(setId);
    expect((await getSpokenState(asha)).stage).toBe('ready');
  });

  it('says it when no line could be made', async () => {
    llm.answer('spoken.write', () => ({ ...WRITTEN, headline: null, jobs: [] }));
    const { setId } = await send([{ question: 'now', typed: 'hello hello' }]);
    await writeUp(setId);
    expect(await getSpokenState(asha)).toMatchObject({ failure: 'nothing', canRetry: false });
  });

  it('never pays twice for hearing: a second try starts from the words', async () => {
    const { setId } = await send([spoken('now', NOW), spoken('better', BETTER)]);
    llm.answer('spoken.write', () => {
      throw new LlmError('unavailable', 'down');
    });
    await expect(writeUp(setId, { isLastTry: false })).rejects.toThrow();
    expect(storage.files.size).toBe(0);
    expect(await getSpokenState(asha)).toMatchObject({ stage: 'writing', isHeard: true });
    await writeUp(setId, { isLastTry: true });
    expect(await getSpokenState(asha)).toMatchObject({ stage: 'failed', canRetry: true });
    llm.answer('spoken.write', () => WRITTEN);
    await retrySpoken(asha);
    await writeUp(setId);
    expect((await getSpokenState(asha)).stage).toBe('ready');
    expect(asks('audio')).toHaveLength(1);
  });
});

describe('taking answers in', () => {
  it('makes one set of the same set sent twice, and leaves no file behind', async () => {
    const key = randomUUID();
    const first = await send([spoken('now', NOW)], key);
    expect(await send([spoken('now', NOW)], key)).toEqual(first);
    expect(storage.files.size).toBe(1);
  });

  it('stops after a few sets a day, and throws the one before away', async () => {
    for (let at = 0; at < SETS_PER_DAY; at += 1) await send([spoken('now', NOW)]);
    expect(storage.files.size).toBe(1);
    await expect(send([spoken('now', NOW)])).rejects.toMatchObject({ code: 'rate_limited' });
    expect(storage.files.size).toBe(1);
    await send(
      [{ question: 'now', typed: NOW }],
      undefined,
      new Date(Date.now() + 25 * 60 * MINUTE),
    );
  });

  it.each([
    ['another kind of file', { bytes: new Uint8Array(4000).fill(9), contentType: 'audio/webm' }],
    ['a kind we do not take', { bytes: fakeAudio('webm'), contentType: 'video/webm' }],
    ['one that is too long', { bytes: fakeAudio('webm'), contentType: 'audio/webm', seconds: 200 }],
    ['one that is too large', { bytes: fakeAudio('webm', 3_000_000), contentType: 'audio/webm' }],
  ])('refuses %s and keeps nothing', async (_name, given) => {
    await expect(send([{ question: 'now', seconds: 9, ...given }])).rejects.toMatchObject({
      code: 'validation',
    });
    expect(storage.files.size).toBe(0);
  });

  it('refuses an empty set', async () => {
    await expect(send([{ question: 'now', typed: ' ' }])).rejects.toThrow('at least one');
  });
});

describe('confirming', () => {
  async function ready() {
    const { setId } = await send([
      { question: 'now', typed: NOW },
      { question: 'better', typed: BETTER },
    ]);
    await writeUp(setId);
  }

  it('makes the profile of what was confirmed, and erases what was said', async () => {
    await ready();
    await confirmSpoken(asha, CONFIRMED);
    expect(await getConfirmedProfile(asha)).toMatchObject({
      fullName: 'Asha Rao',
      experience: [{ company: 'Lotus Foods', highlights: [{ text: 'Trained the new staff' }] }],
    });
    expect(await everythingStored()).not.toMatch(/store manager|trained/i);
    expect((await getSpokenState(asha)).stage).toBe('start');
    await expect(confirmSpoken(asha, CONFIRMED)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('adds to a profile that is there, and refuses one changed in between', async () => {
    await saveProfile(
      asha,
      {
        fullName: 'Asha Rao',
        headline: 'Head of store',
        experience: [
          {
            company: 'Lotus Foods',
            title: 'Store Manager',
            highlights: [{ text: 'Opened a shop' }],
          },
        ],
        education: [],
        skills: [],
      },
      {},
    );
    const before = await getConfirmedProfile(asha);
    const job = { ...CONFIRMED.jobs[0], into: before!.experience[0]!.id };
    await ready();
    await expect(
      confirmSpoken(asha, { ...CONFIRMED, seenAt: '2020-01-01T00:00:00.000Z', jobs: [job] }),
    ).rejects.toMatchObject({ code: 'conflict' });
    await confirmSpoken(asha, {
      ...CONFIRMED,
      seenAt: before!.updatedAt.toISOString(),
      jobs: [job],
    });
    const after = await getConfirmedProfile(asha);
    expect(after?.headline).toBe('Head of store');
    expect(after?.experience).toHaveLength(1);
    expect(after?.experience[0]?.highlights.map((line) => line.text)).toEqual([
      'Opened a shop',
      'Trained the new staff',
    ]);
  });

  it('keeps the lines when a job has no company yet', async () => {
    await ready();
    await expect(
      confirmSpoken(asha, { ...CONFIRMED, jobs: [{ ...CONFIRMED.jobs[0], company: '' }] }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect((await getSpokenState(asha)).stage).toBe('ready');
  });

  it("does not touch another person's set", async () => {
    await ready();
    const ravi = await createTestUser('ravi');
    await dropSpoken(ravi);
    await expect(confirmSpoken(ravi, CONFIRMED)).rejects.toMatchObject({ code: 'conflict' });
    expect((await getSpokenState(asha)).stage).toBe('ready');
  });
});

describe('deleting', () => {
  const later = (minutes: number) => ({ now: new Date(Date.now() + minutes * MINUTE) });

  it('deletes sound nobody could write down before the hour is over', async () => {
    await send([spoken('now', NOW)]);
    await runSpokenUpkeep(later(40));
    expect(storage.files.size).toBe(1);
    await runSpokenUpkeep(later(50));
    expect(storage.files.size).toBe(0);
    expect(await getSpokenState(asha)).toMatchObject({ stage: 'failed', canRetry: false });
    expect(await overdueSoundQueue.load(later(90).now)).toEqual([]);
  });

  it('tries again when a file would not go, and tells staff after the hour', async () => {
    const { setId } = await send([spoken('now', NOW), spoken('better', BETTER)]);
    const remove = vi.spyOn(storage, 'remove').mockRejectedValue(new Error('disk'));
    await writeUp(setId);
    expect((await getSpokenState(asha)).stage).toBe('ready');
    expect(storage.files.size).toBe(2);
    expect(await overdueSoundQueue.load(later(61).now)).toHaveLength(2);
    remove.mockRestore();
    await runSpokenUpkeep();
    expect(storage.files.size).toBe(0);
    expect(await overdueSoundQueue.load(later(61).now)).toEqual([]);
  });

  it('deletes a file no row names', async () => {
    await storage.put(`spoken/${asha}/left.webm`, new Uint8Array([1]));
    await runSpokenUpkeep(later(10));
    expect(storage.files.size).toBe(1);
    await runSpokenUpkeep(later(50));
    expect(storage.files.size).toBe(0);
  });

  it('erases words and lines nobody confirmed within the day, then the row', async () => {
    const { setId } = await send([
      { question: 'now', typed: NOW },
      { question: 'better', typed: BETTER },
    ]);
    await writeUp(setId);
    await runSpokenUpkeep(later(23 * 60));
    expect((await getSpokenState(asha)).stage).toBe('ready');
    await runSpokenUpkeep(later(24 * 60));
    expect(await everythingStored()).not.toMatch(/store manager|trained/i);
    await runSpokenUpkeep(later(49 * 60));
    expect(await everythingStored()).toBe('[]');
  });

  it('keeps nothing of a set thrown away while it was being heard', async () => {
    const { setId } = await send([spoken('now', NOW)]);
    const hear = llm.transcribeRecordings.bind(llm);
    vi.spyOn(llm, 'transcribeRecordings').mockImplementation(async (request) => {
      await dropSpoken(asha);
      return hear(request);
    });
    await writeUp(setId);
    expect(storage.files.size).toBe(0);
    expect(asks('structured')).toHaveLength(0);
    expect(await everythingStored()).not.toMatch(/store manager/i);
  });

  it('takes everything with a deleted account', async () => {
    await send([spoken('now', NOW), { question: 'tools', typed: 'Tally' }]);
    const erase = eraseSteps().find(([name]) => name === 'spoken')?.[1];
    const now = new Date();
    await erase?.({ userId: asha, kind: 'candidate', email: null, closedAt: now, now });
    expect(storage.files.size).toBe(0);
    expect(await everythingStored()).toBe('[]');
  });
});
