import { enqueueUnique } from '@/lib/jobs/queue';
import { DRAFT_ATTEMPTS, OUTREACH_DRAFT_JOB } from './drafts';
import { findPitchByThread, listDueFollowUps, takePitchesToWatch } from './queries';
import { REPLY_WATCH_DAYS } from './types';

export const OUTREACH_TICK_JOB = 'outreach.tick';
export const OUTREACH_CHECK_JOB = 'outreach.check_replies';

const BATCH = 200;

/**
 * The recurring look: queue a draft for each follow-up that has come due, and a check
 * for replies on each sent pitch that is still open. It only queues; it sends nothing.
 */
export async function runTick(
  options: { now?: Date } = {},
): Promise<{ drafts: number; checks: number }> {
  const now = options.now ?? new Date();
  const due = await listDueFollowUps(now, BATCH);
  for (const messageId of due) {
    await enqueueUnique(OUTREACH_DRAFT_JOB, { messageId }, { maxAttempts: DRAFT_ATTEMPTS });
  }
  const since = new Date(now.getTime() - REPLY_WATCH_DAYS * 24 * 60 * 60 * 1000);
  const watch = await takePitchesToWatch(since, BATCH, now);
  for (const pitchId of watch)
    await enqueueUnique(OUTREACH_CHECK_JOB, { pitchId }, { maxAttempts: 3 });
  return { drafts: due.length, checks: watch.length };
}

/** Look for replies on the pitch this thread belongs to, soon. Used when a reply is known to have arrived. */
export async function queueReplyCheckForThread(userId: number, threadId: string): Promise<void> {
  const pitchId = await findPitchByThread(userId, threadId);
  if (pitchId !== null) await enqueueUnique(OUTREACH_CHECK_JOB, { pitchId }, { maxAttempts: 3 });
}
