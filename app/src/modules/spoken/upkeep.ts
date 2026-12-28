import { inSqlTransaction } from '@/lib/db/tx';
import { isQueuedOrRunning } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import type { StaffQueue } from '@/modules/staff';
import { getPorts } from '@/ports/registry';
import {
  closeSet,
  finishWriting,
  knownSound,
  listOpenBefore,
  listSoundBefore,
  listSoundToDrop,
  listStuck,
  purgeRows,
} from './queries';
import { ROW_LIMIT_MS, SOUND_LIMIT_MS, WORDS_LIMIT_MS } from './questions';
import { SPOKEN_WRITE_JOB } from './sets';
import { FOLDER, dropSound } from './sound';

const HOUR_MS = 60 * 60 * 1000;
const STUCK_MS = 15 * 60 * 1000;

/** Tells staff when a recording is still there after the hour the screen promises. */
export const overdueSoundQueue: StaffQueue = {
  key: 'spoken_sound',
  label: 'Spoken answers not deleted on time',
  quietMinutes: 60,
  async load(now) {
    const late = await listSoundBefore(new Date(now.getTime() - HOUR_MS));
    return late.map(({ id, arrivedAt }) => ({
      id,
      clocks: [
        {
          name: 'decision',
          startedAt: arrivedAt,
          dueAt: new Date(arrivedAt.getTime() + HOUR_MS),
        },
      ],
    }));
  },
};

/** Keeps what the screen promises when something went wrong. No step stops another. */
export async function runSpokenUpkeep({ now = new Date() }: { now?: Date } = {}): Promise<void> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const step = async (name: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      getLogger().warn('spoken.upkeep_step_failed', { step: name, err: error });
    }
  };
  await step('old_sound', async () => {
    const old = await listSoundBefore(ago(SOUND_LIMIT_MS));
    for (const setId of new Set(old.map((sound) => sound.setId))) {
      await finishWriting(setId, { status: 'failed', failure: 'service' });
    }
    await dropSound(old.map((sound) => sound.key));
  });
  await step('leftover_sound', async () => dropSound(await listSoundToDrop()));
  await step('unnamed_sound', async () => {
    const { storage } = getPorts();
    const before = ago(SOUND_LIMIT_MS);
    await storage.removeUnfinished(FOLDER, before);
    const old = (await storage.list(FOLDER)).filter((file) => file.modifiedAt < before);
    const known = await knownSound(old.map((file) => file.key));
    for (const { key } of old) if (!known.has(key)) await storage.remove(key);
  });
  await step('old_words', async () => {
    for (const id of await listOpenBefore(ago(WORDS_LIMIT_MS))) {
      await dropSound(await inSqlTransaction((tx) => closeSet(tx, id, 'dropped')));
    }
  });
  await step('stuck', async () => {
    for (const setId of await listStuck(ago(STUCK_MS))) {
      if (await isQueuedOrRunning(SPOKEN_WRITE_JOB, { setId })) continue;
      await finishWriting(setId, { status: 'failed', failure: 'service' });
    }
  });
  await step('rows', () => purgeRows(ago(ROW_LIMIT_MS)));
}
