import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { checkFrom, notesFrom } from '@/adapters/fakes/notetaker-responders';
import { closeDb, getPool } from '@/lib/db';
import { LlmError, type LlmErrorKind } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { micOnly } from '@/test/notetaker';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { AUDIO_SECONDS_LIMIT, DAY_MS, SUMMARIES_PER_DAY } from './limits';
import { getNotes, retrySummary } from './notes';
import { runSummary } from './summarise';
import { chunkRows, jobsOf, recordAndFinish, sessionRow, TALK } from './testing';
import { runTranscription } from './transcribe';

let llm: FakeLlm;
let storage: MemoryStorage;
let asha: number;

beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  llm.hears = true;
  llm.answer('notetaker.summary', notesFrom);
  llm.answer('notetaker.check', checkFrom());
  asha = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const heard = () => llm.requests.filter((request) => request.kind === 'audio').length;
const outage = (kind: LlmErrorKind = 'unavailable') =>
  vi.spyOn(llm, 'transcribeAudio').mockRejectedValue(new LlmError(kind, 'down'));

describe('transcription', () => {
  it('writes up both sides in order and deletes every piece of audio', async () => {
    const id = await recordAndFinish(asha);
    expect(storage.files.size).toBe(4);
    await runTranscription(id);
    expect(storage.files.size).toBe(0);
    const notes = await getNotes(asha, id);
    expect(notes?.status).toBe('ready');
    expect(
      notes?.transcript.map((entry) => entry.type === 'turn' && [entry.speaker, entry.text]),
    ).toEqual([
      ['Others', 'Thanks for joining. Why do you want this role?'],
      ['You', 'I ran the pricing test at Lantern Labs.'],
      ['Others', 'The team is six people in Pune. Next we do a case round on Friday.'],
      ['You', 'I will send you the case study.'],
    ]);
    expect((await chunkRows(id)).every((row) => row.storage_key === null)).toBe(true);
    expect(await jobsOf('notetaker.summary')).toEqual([{ sessionId: id }]);
  });

  it('is safe to run twice, and at the same time, without paying twice', async () => {
    const id = await recordAndFinish(asha);
    await Promise.all([runTranscription(id), runTranscription(id)]);
    await runTranscription(id);
    expect(heard()).toBe(4);
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM notetaker_segments');
    expect(rows[0].n).toBe(5);
    expect((await sessionRow(id)).status).toBe('ready');
  });

  it('deletes each piece as soon as its own words are saved, not at the end', async () => {
    const id = await recordAndFinish(asha);
    const original = llm.transcribeAudio.bind(llm);
    let calls = 0;
    const spy = vi.spyOn(llm, 'transcribeAudio').mockImplementation(async (request) => {
      calls += 1;
      if (calls > 1) throw new LlmError('unavailable', 'down');
      return original(request);
    });
    await expect(runTranscription(id, { atOnce: 1 })).rejects.toThrow();
    expect(storage.files.size).toBe(3);
    spy.mockRestore();
    await runTranscription(id);
    expect(storage.files.size).toBe(0);
    expect((await sessionRow(id)).status).toBe('ready');
  });

  it('turns a piece that cannot be read into a marked gap, and keeps the rest', async () => {
    const id = await recordAndFinish(asha);
    const original = llm.transcribeAudio.bind(llm);
    vi.spyOn(llm, 'transcribeAudio').mockImplementation(async (request) => {
      if (new TextDecoder().decode(request.audio).includes('case round')) {
        throw new LlmError('invalid_output', 'bad');
      }
      return original(request);
    });
    // Three tries, then a gap. Each run is one try, as the queue would do it.
    await runTranscription(id);
    const row = (await chunkRows(id)).find((chunk) => chunk.status === 'failed');
    expect(row).toMatchObject({
      track: 'tab',
      seq: 1,
      failure: 'unreadable',
      storage_key: null,
      attempt_count: 3,
    });
    expect(storage.files.size).toBe(0);
    const notes = await getNotes(asha, id);
    expect(notes?.status).toBe('ready');
    expect(notes?.transcript.filter((entry) => entry.type === 'gap')).toEqual([
      { type: 'gap', whose: 'Others', reason: 'unreadable', atMs: 30_000, endMs: 60_000 },
    ]);
  });

  it('never asks the AI about a silent piece, which it would invent words for', async () => {
    const id = await recordAndFinish(asha, { tab: [[]], mic: [['0|2|Hello there.']] });
    const silence = readFileSync(path.join(__dirname, '../../test/fixtures/audio/silence.webm'));
    const tab = (await chunkRows(id)).find((chunk) => chunk.track === 'tab');
    storage.files.set(tab?.storage_key as string, new Uint8Array(silence));
    await runTranscription(id);
    expect(heard()).toBe(1);
    const notes = await getNotes(asha, id);
    expect(notes?.status).toBe('ready');
    // Silence is not a gap: nothing is missing.
    expect(notes?.transcript).toHaveLength(1);
    expect(storage.files.size).toBe(0);
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM notetaker_usage WHERE kind = 'audio'`,
    );
    expect(rows[0].n).toBe(1);
  });

  it('keeps words the AI puts where nobody spoke, marks them, and takes no notes from them', async () => {
    const id = await recordAndFinish(asha, { tab: [['1|4|x']], mic: [[]] });
    vi.spyOn(llm, 'transcribeAudio').mockResolvedValue({
      text: '',
      segments: [
        { startSeconds: 1, endSeconds: 4, text: 'The team is six people.' },
        { startSeconds: 20, endSeconds: 24, text: 'We offer you the role at forty lakhs.' },
      ],
    });
    await runTranscription(id);
    await runSummary(id);
    const notes = await getNotes(asha, id);
    expect(
      notes?.transcript.map((entry) => entry.type === 'turn' && [entry.text, entry.mark]),
    ).toEqual([
      ['The team is six people.', null],
      ['We offer you the role at forty lakhs.', 'uncertain'],
    ]);
    expect(JSON.stringify(llm.requests.at(-1)?.data)).not.toContain('lakhs');
    expect(JSON.stringify([notes?.points, notes?.thankYouText])).not.toContain('lakhs');
    expect(notes?.points.length).toBeGreaterThan(0);
  });

  it('writes no notes when every word is uncertain, and does not call it silence', async () => {
    const id = await recordAndFinish(asha, { mic: [['0|2|x']] }, micOnly());
    const [row] = await chunkRows(id);
    const noise = readFileSync(path.join(__dirname, '../../test/fixtures/audio/room-noise.webm'));
    storage.files.set(row?.storage_key as string, new Uint8Array(noise));
    vi.spyOn(llm, 'transcribeAudio').mockResolvedValue({
      text: '',
      segments: [{ startSeconds: 0, endSeconds: 8, text: 'We would like to offer you the role.' }],
    });
    await runTranscription(id);
    expect(await sessionRow(id)).toMatchObject({ status: 'ready', summary_status: 'skipped' });
    expect((await getNotes(asha, id))?.transcript).toMatchObject([{ mark: 'uncertain' }]);
    expect(await jobsOf('notetaker.summary')).toEqual([]);
  });

  it('charges for the sound in the file, not for the length its sender claims', async () => {
    const id = await recordAndFinish(asha, { mic: [['0|2|Hello there.']] }, micOnly());
    await getPool().query('UPDATE notetaker_chunks SET duration_ms = 1');
    await runTranscription(id);
    const { rows } = await getPool().query(
      `SELECT amount FROM notetaker_usage WHERE kind = 'audio'`,
    );
    expect(rows).toEqual([{ amount: 30 }]);
  });

  it('holds the 30-day limit against a piece that claims to be short', async () => {
    const id = await recordAndFinish(asha, { mic: [['0|2|Hello there.']] }, micOnly());
    await getPool().query('UPDATE notetaker_chunks SET duration_ms = 1');
    await getPool().query(
      `INSERT INTO notetaker_usage (user_id, kind, amount) VALUES ($1, 'audio', $2)`,
      [asha, AUDIO_SECONDS_LIMIT - 25],
    );
    await runTranscription(id);
    expect(heard()).toBe(0);
    expect((await chunkRows(id))[0]).toMatchObject({ failure: 'limit', storage_key: null });
    const { rows } = await getPool().query(
      `SELECT sum(amount)::int AS n FROM notetaker_usage WHERE kind = 'audio'`,
    );
    expect(rows[0].n).toBe(AUDIO_SECONDS_LIMIT - 25);
  });

  it.each(['rejected_input', 'timeout'] as const)(
    'gives a piece three tries in three separate runs when the AI says %s',
    async (kind) => {
      const id = await recordAndFinish(asha, { mic: [['0|2|Hello there.']] }, micOnly());
      const spy = outage(kind);
      await expect(runTranscription(id)).rejects.toThrow();
      await expect(runTranscription(id)).rejects.toThrow();
      expect(storage.files.size).toBe(1);
      expect((await chunkRows(id))[0]).toMatchObject({ status: 'stored', attempt_count: 2 });
      await runTranscription(id);
      expect(spy).toHaveBeenCalledTimes(3);
      expect((await chunkRows(id))[0]).toMatchObject({ status: 'failed', storage_key: null });
    },
  );

  it('marks pieces that never arrived', async () => {
    const id = await recordAndFinish(asha, { ...TALK, mic: [TALK.mic![0]!, null] });
    await runTranscription(id);
    const gaps = (await getNotes(asha, id))?.transcript.filter((entry) => entry.type === 'gap');
    expect(gaps).toEqual([
      { type: 'gap', whose: 'You', reason: 'missing', atMs: 30_000, endMs: 60_000 },
    ]);
  });

  it('waits out an AI outage without losing audio or using up tries', async () => {
    const id = await recordAndFinish(asha);
    for (const kind of ['unavailable', 'rate_limited', 'not_authorised'] as const) {
      const spy = outage(kind);
      for (let i = 0; i < 4; i += 1) await expect(runTranscription(id)).rejects.toThrow();
      spy.mockRestore();
    }
    expect((await chunkRows(id)).map((row) => [row.status, row.attempt_count])).toEqual(
      Array(4).fill(['stored', 0]),
    );
    await runTranscription(id);
    expect((await sessionRow(id)).status).toBe('ready');
  });

  it('never sends something that is not a recording to the AI', async () => {
    const id = await recordAndFinish(asha, { mic: [['0|2|Hello there.']] }, micOnly());
    const key = [...storage.files.keys()][0]!;
    // It begins like a recording, and is none.
    storage.files.set(key, new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...Buffer.from('not audio')]));
    await runTranscription(id);
    expect(heard()).toBe(0);
    expect((await chunkRows(id))[0]).toMatchObject({ failure: 'unreadable' });
    expect((await sessionRow(id)).status).toBe('failed');
    expect(storage.files.size).toBe(0);
  });

  it('stops sending audio at the 30-day limit and says so in the transcript', async () => {
    const id = await recordAndFinish(asha);
    await getPool().query(
      `INSERT INTO notetaker_usage (user_id, kind, amount) VALUES ($1, 'audio', $2)`,
      [asha, AUDIO_SECONDS_LIMIT - 45],
    );
    await runTranscription(id, { atOnce: 1 });
    expect(heard()).toBe(1);
    expect((await chunkRows(id)).filter((row) => row.failure === 'limit')).toHaveLength(3);
    expect(storage.files.size).toBe(0);
  });

  it('fails plainly when nothing was recorded, and finds no notes in silence', async () => {
    const empty = await recordAndFinish(asha, { mic: [] }, micOnly());
    await runTranscription(empty);
    expect((await sessionRow(empty)).status).toBe('failed');
    const silent = await recordAndFinish(asha, { mic: [[]] }, micOnly());
    await runTranscription(silent);
    expect(await sessionRow(silent)).toMatchObject({ status: 'ready', summary_status: 'skipped' });
    expect(await jobsOf('notetaker.summary')).toEqual([]);
  });

  it('writes nothing for a recording deleted while it was being written up', async () => {
    const { deleteNotes } = await import('./sessions');
    const id = await recordAndFinish(asha);
    const original = llm.transcribeAudio.bind(llm);
    vi.spyOn(llm, 'transcribeAudio').mockImplementationOnce(async (request) => {
      await deleteNotes(asha, id);
      return original(request);
    });
    await runTranscription(id, { atOnce: 1 });
    for (const table of ['sessions', 'chunks', 'segments']) {
      const { rows } = await getPool().query(`SELECT count(*)::int AS n FROM notetaker_${table}`);
      expect(rows[0].n, table).toBe(0);
    }
    expect(storage.files.size).toBe(0);
  });
});

describe('notes', () => {
  const written = async () => {
    const id = await recordAndFinish(asha);
    await runTranscription(id);
    return id;
  };

  it('gives points with quotes and times, and a thank-you draft', async () => {
    const id = await written();
    await runSummary(id);
    const notes = await getNotes(asha, id);
    expect(notes?.summaryStatus).toBe('ready');
    expect(notes?.points.map((point) => [point.kind, point.quoteAtMs])).toEqual([
      ['question', 1000],
      ['team', 20_000],
      ['process', 20_000],
      ['next_step', 20_000],
      ['follow_up', 42_000],
      ['prepare', 20_000],
      ['practice', 6000],
    ]);
    expect(notes?.points[0]?.answer).toMatchObject({ atMs: 6000 });
    expect(notes?.thankYouText).toContain('It was good to hear how the team works.');
  });

  it('keeps the transcript when the notes fail, and lets the candidate ask again', async () => {
    const id = await written();
    llm.answer('notetaker.summary', () => ({ nonsense: true }));
    await runSummary(id);
    const failed = await getNotes(asha, id);
    expect(failed).toMatchObject({ status: 'ready', summaryStatus: 'failed', points: [] });
    expect(failed?.transcript.length).toBeGreaterThan(0);
    const ravi = await createTestUser('ravi');
    await expect(retrySummary(ravi, id)).rejects.toMatchObject({ code: 'not_found' });
    llm.answer('notetaker.summary', notesFrom);
    await retrySummary(asha, id);
    await runSummary(id);
    expect((await getNotes(asha, id))?.summaryStatus).toBe('ready');
  });

  const summariesUsed = async () => {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM notetaker_usage WHERE kind = 'summary'`,
    );
    return rows[0].n as number;
  };
  const failWith = (task: string, kind: LlmErrorKind) =>
    llm.answer(task, () => {
      throw new LlmError(kind, 'no');
    });

  it('waits through an AI outage at no cost', async () => {
    const id = await written();
    failWith('notetaker.summary', 'unavailable');
    for (let run = 0; run < 5; run += 1) await expect(runSummary(id)).rejects.toThrow();
    expect(await sessionRow(id)).toMatchObject({
      summary_status: 'pending',
      summary_attempt_count: 0,
    });
    expect(await summariesUsed()).toBe(0);
  });

  it('counts a call that took too long, and gives up after two', async () => {
    const id = await written();
    failWith('notetaker.summary', 'timeout');
    await expect(runSummary(id)).rejects.toThrow();
    expect((await sessionRow(id)).summary_status).toBe('pending');
    await runSummary(id);
    for (let run = 0; run < 5; run += 1) await runSummary(id);
    expect((await sessionRow(id)).summary_status).toBe('failed');
    expect(await summariesUsed()).toBe(2);
    expect(llm.requests.filter((request) => request.task === 'notetaker.summary')).toHaveLength(2);
  });

  it('counts tries across runs, so a worker that keeps dying cannot go on paying', async () => {
    const id = await written();
    await getPool().query('UPDATE notetaker_sessions SET summary_attempt_count = 2');
    await runSummary(id);
    expect((await sessionRow(id)).summary_status).toBe('failed');
    expect(await summariesUsed()).toBe(0);
  });

  it('keeps no note when the check cannot be made, and what was paid stays paid', async () => {
    const id = await written();
    failWith('notetaker.check', 'unavailable');
    await expect(runSummary(id)).rejects.toThrow();
    expect(await getNotes(asha, id)).toMatchObject({ summaryStatus: 'pending', points: [] });
    expect(await summariesUsed()).toBe(1);
    await runSummary(id);
    expect(await getNotes(asha, id)).toMatchObject({ summaryStatus: 'failed', points: [] });
    expect(await summariesUsed()).toBe(2);
  });

  it('drops a note its words do not support', async () => {
    const id = await written();
    llm.answer('notetaker.check', checkFrom(['six people']));
    await runSummary(id);
    const kinds = (await getNotes(asha, id))?.points.map((point) => point.kind);
    expect(kinds).toContain('question');
    expect(kinds).not.toContain('team');
  });

  it('names the daily limit, when it ends, and lets nobody press in vain', async () => {
    const id = await written();
    const now = new Date();
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);
    for (let n = 0; n < SUMMARIES_PER_DAY; n += 1) {
      await getPool().query(
        `INSERT INTO notetaker_usage (user_id, kind, amount, created_at)
         VALUES ($1, 'summary', 1, $2)`,
        [asha, hoursAgo(20 - n)],
      );
    }
    await runSummary(id);
    const until = new Date(hoursAgo(20).getTime() + DAY_MS);
    expect(await getNotes(asha, id)).toMatchObject({
      summaryStatus: 'failed',
      summaryLimitUntil: until,
    });
    await expect(retrySummary(asha, id)).rejects.toMatchObject({
      code: 'rate_limited',
      message: expect.stringContaining('10 times in 24 hours'),
    });
    await getPool().query(`UPDATE notetaker_usage SET created_at = created_at - interval '1 day'`);
    expect((await getNotes(asha, id))?.summaryLimitUntil).toBeNull();
    await retrySummary(asha, id);
    await runSummary(id);
    expect((await getNotes(asha, id))?.summaryStatus).toBe('ready');
  });

  it('are the owner’s only', async () => {
    const id = await written();
    const ravi = await createTestUser('ravi');
    expect(await getNotes(ravi, id)).toBeNull();
    const { listNotes } = await import('./notes');
    expect(await listNotes(ravi)).toEqual([]);
    expect(await listNotes(asha)).toHaveLength(1);
  });
});
