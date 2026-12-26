import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { deleteNotes } from './sessions';
import { chunkRows, jobsOf, record, recordAndFinish, sessionRow, TALK } from './testing';
import { runTranscription } from './transcribe';
import { getNotes } from './notes';
import { overdueAudioQueue, runNotetakerUpkeep } from './upkeep';

const HOUR = 60 * 60 * 1000;
let llm: FakeLlm;
let storage: MemoryStorage;
let asha: number;
const after = (hours: number) => ({ now: new Date(Date.now() + hours * HOUR) });

beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  llm.hears = true;
  asha = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

it('closes a recording after 24 hours of silence and writes up what there is', async () => {
  const id = await record(asha, {
    tab: [TALK.tab![0]!, null, TALK.tab![1]!],
    mic: [TALK.mic![0]!],
  });
  await runNotetakerUpkeep(after(23));
  expect((await sessionRow(id)).status).toBe('recording');
  await runNotetakerUpkeep(after(25));
  expect(await sessionRow(id)).toMatchObject({
    status: 'processing',
    finish_reason: 'interrupted',
  });
  // The hole in the middle is known; nobody can know about pieces after the last.
  expect((await chunkRows(id)).filter((row) => row.status === 'missing')).toMatchObject([
    { track: 'tab', seq: 1 },
  ]);
  expect(await jobsOf('notetaker.transcribe')).toEqual([{ sessionId: id }]);
  await runTranscription(id);
  expect((await sessionRow(id)).status).toBe('ready');
});

it('puts work back in the queue when its job was lost', async () => {
  const id = await recordAndFinish(asha);
  await getPool().query('DELETE FROM jobs');
  await runNotetakerUpkeep(after(1));
  await runNotetakerUpkeep(after(1));
  expect(await jobsOf('notetaker.transcribe')).toEqual([{ sessionId: id }]);
});

it('deletes audio 24 hours after the end even if it was never written up', async () => {
  const id = await recordAndFinish(asha);
  await runNotetakerUpkeep(after(25));
  expect(storage.files.size).toBe(0);
  expect((await sessionRow(id)).status).toBe('failed');
  expect((await chunkRows(id)).every((row) => row.failure === 'expired')).toBe(true);
});

it('keeps what was written up when the rest runs out of time', async () => {
  const id = await recordAndFinish(asha);
  await getPool().query(
    `UPDATE notetaker_chunks SET attempt_count = 0, claimed_at = now() WHERE track = 'mic'`,
  );
  await runTranscription(id);
  expect((await sessionRow(id)).status).toBe('processing');
  await runNotetakerUpkeep(after(25));
  expect(await sessionRow(id)).toMatchObject({ status: 'ready', summary_status: 'pending' });
  expect(storage.files.size).toBe(0);
});

it('never keeps audio past 72 hours, whatever state the recording is in', async () => {
  const id = await record(asha);
  // A recording kept "open" for days by a trickle of pieces.
  await getPool().query(
    `UPDATE notetaker_sessions SET last_chunk_at = now() + interval '72 hours'`,
  );
  await runNotetakerUpkeep(after(73));
  expect(storage.files.size).toBe(0);
  expect((await chunkRows(id)).every((row) => row.status === 'failed')).toBe(true);
});

it('finishes a delete whose files could not be removed at the time', async () => {
  const id = await recordAndFinish(asha);
  const spy = vi.spyOn(storage, 'remove').mockRejectedValue(new Error('storage down'));
  await expect(deleteNotes(asha, id)).rejects.toThrow('storage down');
  const { listNotes } = await import('./notes');
  expect(await listNotes(asha)).toEqual([]);
  spy.mockRestore();
  await runNotetakerUpkeep();
  expect(storage.files.size).toBe(0);
  expect(await sessionRow(id)).toBeUndefined();
});

it('removes a file whose words were saved but whose deletion failed', async () => {
  const id = await recordAndFinish(asha);
  const spy = vi.spyOn(storage, 'remove').mockRejectedValue(new Error('storage down'));
  await runTranscription(id);
  expect((await sessionRow(id)).status).toBe('ready');
  expect(storage.files.size).toBe(4);
  spy.mockRestore();
  await runNotetakerUpkeep();
  expect(storage.files.size).toBe(0);
});

it('erases everything of a person whose account is deleted', async () => {
  const id = await recordAndFinish(asha);
  await runTranscription(id);
  await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
  await runNotetakerUpkeep();
  expect(await sessionRow(id)).toBeUndefined();
});

it('does not call audio deleted, or keep quiet to staff, while a file is still there', async () => {
  const id = await recordAndFinish(asha);
  const spy = vi.spyOn(storage, 'remove').mockRejectedValue(new Error('storage down'));
  await runTranscription(id);
  await runNotetakerUpkeep(after(20));
  expect(await getNotes(asha, id)).toMatchObject({ status: 'ready', hasAudio: true });
  expect(await overdueAudioQueue.load(after(20).now)).toEqual([]);
  // One item for the recording, past its limit, with nothing in it but a number.
  const { now } = after(26);
  const items = await overdueAudioQueue.load(now);
  expect(items).toEqual([
    {
      id,
      clocks: [{ name: 'decision', startedAt: expect.any(Date), dueAt: expect.any(Date) }],
    },
  ]);
  expect(items[0]!.clocks[0]!.dueAt.getTime()).toBeLessThan(now.getTime());
  spy.mockRestore();
  await runNotetakerUpkeep(after(26));
  expect(await getNotes(asha, id)).toMatchObject({ hasAudio: false });
  expect(await overdueAudioQueue.load(now)).toEqual([]);
});

it('tells staff about a deleted recording whose audio is still there', async () => {
  const id = await recordAndFinish(asha);
  vi.spyOn(storage, 'remove').mockRejectedValue(new Error('storage down'));
  await expect(deleteNotes(asha, id)).rejects.toThrow('storage down');
  expect(await overdueAudioQueue.load(after(26).now)).toMatchObject([{ id }]);
});

it('removes audio that no record names, and leaves what is being written alone', async () => {
  await recordAndFinish(asha);
  const orphan = 'notetaker/999/mic-0-abc.webm';
  await storage.put(orphan, new Uint8Array([1]));
  await storage.put('resumes/1/cv.pdf', new Uint8Array([1]));
  await runNotetakerUpkeep();
  expect(storage.files.has(orphan)).toBe(true);
  await runNotetakerUpkeep(after(2));
  expect(storage.files.has(orphan)).toBe(false);
  expect(storage.files.has('resumes/1/cv.pdf')).toBe(true);
  expect(storage.files.size).toBe(5);
});

it('sweeps up what an interrupted upload left half written', async () => {
  const sweep = vi.spyOn(storage, 'removeUnfinished');
  const { now } = after(0);
  await runNotetakerUpkeep({ now });
  expect(sweep).toHaveBeenCalledWith('notetaker', new Date(now.getTime() - HOUR));
});
