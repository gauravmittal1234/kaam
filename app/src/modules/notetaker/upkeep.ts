import { enqueueUnique, isQueuedOrRunning } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { isNotetakerOn } from './access';
import { NOTETAKER_SUMMARY_JOB, NOTETAKER_TRANSCRIBE_JOB } from './job-kinds';
import {
  AUDIO_HARD_LIMIT_MS,
  AUDIO_PERIOD_MS,
  DAY_MS,
  IDLE_CLOSE_MS,
  PROCESSING_LIMIT_MS,
} from './limits';
import {
  expireOldAudio,
  giveUpSummaries,
  listDeletedOwners,
  listDeleting,
  listIdle,
  listLeftoverFiles,
  listPendingSummaries,
  listProcessing,
  purgeOldRecords,
} from './queries';
import { closeAbandoned, deleteAllForUser, eraseSession } from './sessions';
import { dropFile, settle } from './transcribe';

/**
 * The run that keeps the promises when something went wrong: lost computers, lost jobs, a
 * storage that would not delete. Every step stands alone, so one failure stops no other.
 */
export async function runNotetakerUpkeep(options: { now?: Date } = {}): Promise<void> {
  const now = options.now ?? new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const logger = getLogger();
  const step = async (name: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      logger.warn('notetaker.upkeep_step_failed', { step: name, err: error });
    }
  };
  const each = async <T>(name: string, items: Promise<T[]>, work: (item: T) => Promise<unknown>) =>
    step(name, async () => {
      for (const item of await items) await step(name, () => work(item));
    });
  const book = (kind: string) => async (sessionId: number) => {
    if (!(await isQueuedOrRunning(kind, { sessionId }))) await enqueueUnique(kind, { sessionId });
  };

  // Deletes first: what someone asked to be gone goes before anything else is done with it.
  await each('delete', listDeleting(), eraseSession);
  await each('deleted_accounts', listDeletedOwners(), deleteAllForUser);
  await step('summaries', () => giveUpSummaries(ago(DAY_MS)));
  await each('close', listIdle(ago(IDLE_CLOSE_MS)), (id) => closeAbandoned(id, now));
  await each('expire', listProcessing(ago(PROCESSING_LIMIT_MS)), (id) =>
    settle(id, { now, expire: true }),
  );
  await step('hard_limit', () => expireOldAudio(ago(AUDIO_HARD_LIMIT_MS)));
  await each('files', listLeftoverFiles(), ({ id, key }) => dropFile(id, key));
  if (isNotetakerOn()) {
    await each('book_transcripts', listProcessing(now), book(NOTETAKER_TRANSCRIBE_JOB));
    await each('book_summaries', listPendingSummaries(), book(NOTETAKER_SUMMARY_JOB));
  }
  await step('purge', () =>
    purgeOldRecords({
      now,
      failures: ago(DAY_MS),
      usage: ago(AUDIO_PERIOD_MS + DAY_MS),
      tokens: ago(90 * DAY_MS),
    }),
  );
}
