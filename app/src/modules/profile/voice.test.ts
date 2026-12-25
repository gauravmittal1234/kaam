import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { deleteVoiceIntro, getVoiceIntro, readVoiceIntro, saveVoiceIntro } from './voice';

const pool = getPool();
let storage: MemoryStorage;
let userId: number;

beforeEach(async () => {
  await resetDatabase();
  ({ storage } = useTestPorts());
  userId = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const webm = fakeAudio('webm');

describe('saving a voice intro', () => {
  it('stores the recording under a key we made and returns a summary', async () => {
    const saved = await saveVoiceIntro(userId, {
      bytes: webm,
      contentType: 'audio/webm;codecs=opus',
      durationSeconds: 41.6,
    });
    expect(saved).toMatchObject({
      contentType: 'audio/webm',
      byteSize: webm.length,
      durationSeconds: 42,
    });
    expect(await getVoiceIntro(userId)).toEqual(saved);
    const [key] = [...storage.files.keys()];
    expect(key).toMatch(new RegExp(`^voice/${userId}/[a-f0-9]{32}\\.webm$`));
  });

  it.each([
    ['webm', 'audio/webm', 'audio/webm'],
    ['mp4', 'audio/mp4', 'audio/mp4'],
    ['mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'],
    ['ogg', 'audio/ogg; codecs=opus', 'audio/ogg'],
  ] as const)('accepts %s recordings declared as %s', async (kind, declared, stored) => {
    const saved = await saveVoiceIntro(userId, {
      bytes: fakeAudio(kind),
      contentType: declared,
      durationSeconds: 30,
    });
    expect(saved.contentType).toBe(stored);
  });

  it.each([
    ['a type that is not audio', { contentType: 'text/html' }],
    ['a type we do not accept', { contentType: 'audio/wav' }],
    ['bytes that do not match the declared type', { bytes: fakeAudio('ogg') }],
    [
      'a disguised file',
      { bytes: new TextEncoder().encode('<script>alert(1)</script>'.repeat(80)) },
    ],
    ['an empty file', { bytes: new Uint8Array(0) }],
    ['a recording under 20 seconds', { durationSeconds: 19.4 }],
    ['a recording over 60 seconds', { durationSeconds: 60.6 }],
    ['a duration that is not a number', { durationSeconds: Number.NaN }],
    [
      'a file over 5 MB',
      {
        bytes: (() => {
          const big = new Uint8Array(5 * 1024 * 1024 + 1);
          big.set(webm);
          return big;
        })(),
      },
    ],
  ])('refuses %s', async (_label, change) => {
    await expect(
      saveVoiceIntro(userId, {
        bytes: webm,
        contentType: 'audio/webm',
        durationSeconds: 30,
        ...change,
      }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(await getVoiceIntro(userId)).toBeNull();
    expect(storage.files.size).toBe(0);
  });

  it('replaces the earlier recording and removes its audio', async () => {
    const first = await saveVoiceIntro(userId, {
      bytes: webm,
      contentType: 'audio/webm',
      durationSeconds: 25,
    });
    const second = await saveVoiceIntro(userId, {
      bytes: fakeAudio('mp4'),
      contentType: 'audio/mp4',
      durationSeconds: 50,
    });
    expect(second.id).not.toBe(first.id);
    expect(await getVoiceIntro(userId)).toMatchObject({ id: second.id, durationSeconds: 50 });
    expect(storage.files.size).toBe(1);
    expect(await readVoiceIntro(userId, first.id)).toBeNull();
    const { rows } = await pool.query(
      'SELECT count(*)::int AS n FROM voice_intros WHERE deleted_at IS NULL',
    );
    expect(rows[0]).toEqual({ n: 1 });
  });
});

describe('who can hear a voice intro', () => {
  it('only its owner: anyone else gets nothing', async () => {
    const saved = await saveVoiceIntro(userId, {
      bytes: webm,
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    const other = await createTestUser('ravi');
    expect(await readVoiceIntro(other, saved.id)).toBeNull();
    expect(await getVoiceIntro(other)).toBeNull();
    const mine = await readVoiceIntro(userId, saved.id);
    expect(mine?.contentType).toBe('audio/webm');
    expect(mine?.bytes).toEqual(webm);
  });

  it('is gone after its owner deletes it, and only its owner can delete it', async () => {
    const saved = await saveVoiceIntro(userId, {
      bytes: webm,
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    const other = await createTestUser('ravi');
    await deleteVoiceIntro(other);
    expect(await getVoiceIntro(userId)).not.toBeNull();
    await deleteVoiceIntro(userId);
    expect(await getVoiceIntro(userId)).toBeNull();
    expect(await readVoiceIntro(userId, saved.id)).toBeNull();
    expect(storage.files.size).toBe(0);
    // Deleting again is harmless.
    await deleteVoiceIntro(userId);
  });
});
