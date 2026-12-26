import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { interviewNames } from './interviews';
import { DAY_MS, SUMMARIES_PER_DAY, SUMMARY_ATTEMPTS } from './limits';
import {
  countSummaryAttempt,
  listSegments,
  loadSession,
  lockSession,
  returnUsage,
  saveNotes,
  setSummaryStatus,
  sumUsage,
  takeUsage,
} from './queries';
import { buildNotesRequest, checkNotes, type AiNotes } from './summary';
import { thankYouBody } from './thank-you';

/** Notes from a finished transcript. The transcript stands on its own if this fails. */
export async function runSummary(sessionId: number, options: { now?: Date } = {}): Promise<void> {
  const now = options.now ?? new Date();
  const session = await loadSession(sessionId);
  if (session?.status !== 'ready' || session.summaryStatus !== 'pending') return;
  const finish = (work: Parameters<typeof inSqlTransaction>[0]) =>
    inSqlTransaction(async (tx) => {
      const current = await lockSession(tx, sessionId);
      if (current?.status === 'ready' && current.summaryStatus === 'pending') await work(tx);
    });

  const segments = await listSegments(sessionId);
  let notes: AiNotes | null = null;
  for (let attempt = 1; notes === null; attempt += 1) {
    const usageId = await inSqlTransaction(async (tx) => {
      await lockKey(tx, `notetaker:${session.userId}`);
      const used = await sumUsage(tx, session.userId, 'summary', new Date(now.getTime() - DAY_MS));
      if (used >= SUMMARIES_PER_DAY) return null;
      return takeUsage(tx, session.userId, 'summary', 1, now);
    });
    if (usageId === null) return finish((tx) => setSummaryStatus(tx, sessionId, 'failed'));
    await countSummaryAttempt(sessionId);
    try {
      notes = await getPorts().llm.generateStructured(buildNotesRequest(segments, session.mode));
    } catch (error) {
      const kind = error instanceof LlmError ? error.kind : null;
      if (kind !== 'invalid_output' && kind !== 'rejected_input') {
        // The AI could not be reached. The notes stay "being written" for a later run.
        await returnUsage(usageId);
        throw error;
      }
      if (kind === 'rejected_input' || attempt >= SUMMARY_ATTEMPTS) {
        getLogger().warn('notetaker.summary_failed', { sessionId, kind });
        return finish((tx) => setSummaryStatus(tx, sessionId, 'failed'));
      }
    }
  }
  const { points, mentions } = checkNotes(notes, segments, session.mode);
  const names = session.pitchId
    ? (await interviewNames(session.userId)).get(session.pitchId)
    : null;
  await finish((tx) =>
    saveNotes(
      tx,
      sessionId,
      points,
      thankYouBody(names?.roleTitle ?? null, mentions).slice(0, 2000),
    ),
  );
}
