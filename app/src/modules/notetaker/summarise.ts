import { inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { interviewNames } from './interviews';
import { DAY_MS, SUMMARIES_PER_DAY, SUMMARY_ATTEMPTS } from './limits';
import {
  listSegments,
  loadSession,
  lockSession,
  returnUsage,
  saveNotes,
  setSummaryAttempts,
  setSummaryStatus,
  sumUsage,
  takeUsage,
  type SegmentRow,
  type SessionRow,
} from './queries';
import {
  buildCheckRequest,
  buildNotesRequest,
  checkNotes,
  keepSupported,
  modeOf,
} from './summary';
import { thankYouBody } from '@/lib/thank-you';

/** Failures in which the AI did no work, so nothing was paid and the try does not count. */
const OUTAGES = ['unavailable', 'rate_limited', 'not_authorised', 'not_supported', 'over_budget'];

type Kept = ReturnType<typeof keepSupported>;

/** Both passes. `onPaid` is called once the first has answered: from then on nothing is free. */
async function takeNotes(
  segments: SegmentRow[],
  session: SessionRow,
  onPaid: () => void,
): Promise<Kept> {
  const { llm } = getPorts();
  const mode = modeOf(session);
  const notes = await llm.generateStructured(buildNotesRequest(segments, mode));
  onPaid();
  const proposed = checkNotes(notes, segments, mode, session.startedAt);
  if (proposed.pairs.length === 0) return { points: [], mentions: [] };
  return keepSupported(proposed, await llm.generateStructured(buildCheckRequest(proposed.pairs)));
}

/**
 * Notes from a finished transcript. The transcript stands on its own if this fails. Each try
 * is counted before it is made, over all runs, so neither a slow AI nor a worker that dies
 * can go on paying for the same recording.
 */
export async function runSummary(sessionId: number, options: { now?: Date } = {}): Promise<void> {
  const now = options.now ?? new Date();
  const session = await loadSession(sessionId);
  if (session?.status !== 'ready' || session.summaryStatus !== 'pending') return;
  /** The recording, locked, if it still waits for notes. */
  const waiting = async (tx: Sql) => {
    const current = await lockSession(tx, sessionId);
    return current?.status === 'ready' && current.summaryStatus === 'pending' ? current : null;
  };
  const begin = () =>
    inSqlTransaction(async (tx) => {
      await lockKey(tx, `notetaker:${session.userId}`);
      const current = await waiting(tx);
      if (!current) return null;
      const used = await sumUsage(tx, session.userId, 'summary', new Date(now.getTime() - DAY_MS));
      if (current.summaryAttemptCount >= SUMMARY_ATTEMPTS || used >= SUMMARIES_PER_DAY) {
        await setSummaryStatus(tx, sessionId, 'failed');
        return null;
      }
      const attempt = current.summaryAttemptCount + 1;
      await setSummaryAttempts(tx, sessionId, attempt);
      return { attempt, usageId: await takeUsage(tx, session.userId, 'summary', 1, now) };
    });

  const segments = await listSegments(sessionId);
  let kept: Kept | null = null;
  while (kept === null) {
    const started = await begin();
    if (!started) return;
    let isPaid = false;
    try {
      kept = await takeNotes(segments, session, () => {
        isPaid = true;
      });
    } catch (error) {
      const kind = error instanceof LlmError ? error.kind : null;
      const isOutage = kind === null || OUTAGES.includes(kind);
      if (isOutage && !isPaid) {
        // The AI could not be reached. The notes stay "being written" for a later run.
        await returnUsage(started.usageId);
        await setSummaryAttempts(sqlPool(), sessionId, started.attempt - 1);
        throw error;
      }
      if (kind === 'rejected_input' || started.attempt >= SUMMARY_ATTEMPTS) {
        getLogger().warn('notetaker.summary_failed', { sessionId, kind });
        await inSqlTransaction(async (tx) => {
          if (await waiting(tx)) await setSummaryStatus(tx, sessionId, 'failed');
        });
        return;
      }
      // A bad answer is asked for again now. A slow service gets a rest first.
      if (kind !== 'invalid_output') throw error;
    }
  }
  const { points, mentions } = kept;
  const names = (await interviewNames(session.userId))(session);
  const thankYou = thankYouBody(names?.roleTitle ?? null, mentions).slice(0, 2000);
  await inSqlTransaction(async (tx) => {
    if (await waiting(tx)) await saveNotes(tx, sessionId, points, thankYou);
  });
}
