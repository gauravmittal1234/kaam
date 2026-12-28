import { enqueueUnique } from '@/lib/jobs/queue';
import { DRAFT_ATTEMPTS, OUTREACH_DRAFT_JOB } from './drafts';
import {
  findPitchByThread,
  listDueFollowUps,
  listStuckMessages,
  takePitchesToWatch,
} from './queries';
import { stopAnsweredFollowUps } from './replies';
import { OUTREACH_SEND_JOB } from './send';
import { REPLY_WATCH_DAYS, SEND_ATTEMPTS, STUCK_AFTER_MINUTES } from './types';

export const OUTREACH_TICK_JOB = 'outreach.tick';
export const OUTREACH_CHECK_JOB = 'outreach.check_replies';

const BATCH = 200;

/**
 * The recurring look: stop the follow-ups a hiring team has answered, queue a draft for each follow-up that has come due, a check for
 * replies on the sent pitches that are still open (those checked longest ago first, so all
 * are reached in turn), and a new job for any message whose own job was lost. It only
 * queues; it sends nothing.
 */
export async function runTick(
  options: { now?: Date } = {},
): Promise<{ drafts: number; checks: number; recovered: number }> {
  const now = options.now ?? new Date();
  // A send or a draft whose job died (the process stopped between the record and the job,
  // or on its last attempt) would otherwise wait for ever. The jobs are safe to run twice.
  const stuck = await listStuckMessages(
    new Date(now.getTime() - STUCK_AFTER_MINUTES * 60 * 1000),
    BATCH,
  );
  for (const message of stuck) {
    if (message.status === 'drafting') {
      await enqueueUnique(
        OUTREACH_DRAFT_JOB,
        { messageId: message.id },
        { maxAttempts: DRAFT_ATTEMPTS },
      );
    } else {
      await enqueueUnique(
        OUTREACH_SEND_JOB,
        { messageId: message.id },
        { maxAttempts: SEND_ATTEMPTS },
      );
    }
  }
  await stopAnsweredFollowUps(BATCH, now);
  const due = await listDueFollowUps(now, BATCH);
  for (const messageId of due) {
    await enqueueUnique(OUTREACH_DRAFT_JOB, { messageId }, { maxAttempts: DRAFT_ATTEMPTS });
  }
  const since = new Date(now.getTime() - REPLY_WATCH_DAYS * 24 * 60 * 60 * 1000);
  const watch = await takePitchesToWatch(since, BATCH, now);
  for (const pitchId of watch)
    await enqueueUnique(OUTREACH_CHECK_JOB, { pitchId }, { maxAttempts: 3 });
  return { drafts: due.length, checks: watch.length, recovered: stuck.length };
}

/** Look for replies on the pitch this thread belongs to, soon. Used when a reply is known to have arrived. */
export async function queueReplyCheckForThread(userId: number, threadId: string): Promise<void> {
  const pitchId = await findPitchByThread(userId, threadId);
  if (pitchId !== null) await enqueueUnique(OUTREACH_CHECK_JOB, { pitchId }, { maxAttempts: 3 });
}
