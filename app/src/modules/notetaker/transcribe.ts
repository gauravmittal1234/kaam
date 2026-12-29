import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { NOTETAKER_SUMMARY_JOB, NOTETAKER_TRANSCRIBE_JOB } from './job-kinds';
import { AUDIO_PERIOD_MS, AUDIO_SECONDS_LIMIT, CHUNK_ATTEMPTS, TRANSCRIBE_AT_ONCE } from './limits';
import {
  claimChunk,
  expireChunksOf,
  failChunk,
  forgetFile,
  insertSegments,
  listChunks,
  listSegments,
  lockSession,
  markTranscribed,
  raiseUsage,
  releaseChunk,
  returnUsage,
  settleTranscript,
  sumUsage,
  takeUsage,
  type ClaimedChunk,
} from './queries';
import { hasSound, isTiedToSpeech, listen } from './sound';
import { onServer, type SpeechToText } from './speech-to-text';
import { cleanSegments } from './transcript';

/**
 * Turning audio into words, one piece at a time. A piece's audio is deleted the moment its
 * words are saved. A piece that cannot be read becomes a gap; the rest of the interview is
 * kept. When the AI cannot be reached nothing is given up: the piece waits for a later run.
 */

/** A worker that held a piece this long has died: an AI call never takes as long. */
const HOLD_MS = 10 * 60 * 1000;
/** Stop taking new pieces here, well inside the job's own time limit, and book another run. */
export const RUN_BUDGET_MS = 8 * 60 * 1000;
/** 32 kbit/s, the rate the extension records at: a claimed length shorter than this is wrong. */
const BYTES_PER_SECOND = 4000;

export interface TranscribeOptions {
  now?: Date;
  atOnce?: number;
  signal?: AbortSignal;
  /** Who turns sound into words. */
  speechToText?: SpeechToText;
}

/** Delete a file. If that fails now, its row still names it and the upkeep run tries again. */
export async function dropFile(id: number, key: string): Promise<void> {
  try {
    await getPorts().storage.remove(key);
    await forgetFile(id);
  } catch (error) {
    getLogger().warn('notetaker.audio_not_deleted', { chunkId: id, err: error });
  }
}

type Taken = { chunk: ClaimedChunk; usageId: number | null };

const audioSince = (now: Date) => new Date(now.getTime() - AUDIO_PERIOD_MS);

/** The next piece, paid for by what is claimed of it. `usageId` null: the candidate's AI limit is used up. */
async function take(sessionId: number, now: Date): Promise<Taken | null> {
  return inSqlTransaction(async (tx) => {
    const chunk = await claimChunk(tx, sessionId, now, new Date(now.getTime() - HOLD_MS));
    if (!chunk) return null;
    await lockKey(tx, `notetaker:${chunk.userId}`);
    const seconds = Math.ceil(
      Math.max((chunk.durationMs ?? 0) / 1000, (chunk.byteSize ?? 0) / BYTES_PER_SECOND, 1),
    );
    const used = await sumUsage(tx, chunk.userId, 'audio', audioSince(now));
    if (used + seconds > AUDIO_SECONDS_LIMIT) {
      await failChunk(tx, chunk.id, 'limit');
      return { chunk, usageId: null };
    }
    return { chunk, usageId: await takeUsage(tx, chunk.userId, 'audio', seconds, now) };
  });
}

/** Pay for the sound that is really there. False when that is more than is left. */
const payInFull = (chunk: ClaimedChunk, usageId: number, seconds: number, now: Date) =>
  inSqlTransaction(async (tx) => {
    await lockKey(tx, `notetaker:${chunk.userId}`);
    await raiseUsage(tx, usageId, Math.ceil(seconds));
    const used = await sumUsage(tx, chunk.userId, 'audio', audioSince(now));
    if (used <= AUDIO_SECONDS_LIMIT) return true;
    await failChunk(tx, chunk.id, 'limit');
    return false;
  });

const giveUp = async (chunk: ClaimedChunk, isTry = false) => {
  await inSqlTransaction(async (tx) => {
    await releaseChunk(chunk.id, isTry, tx);
    await failChunk(tx, chunk.id, 'unreadable');
  });
  if (chunk.storageKey) await dropFile(chunk.id, chunk.storageKey);
};

/** `stop` ends the run. It is called before a piece is let go, so no lane takes it up again. */
async function writeUp(
  sessionId: number,
  { chunk, usageId }: Taken,
  now: Date,
  stop: (error: unknown) => void,
  speechToText: SpeechToText,
): Promise<void> {
  const key = chunk.storageKey as string;
  if (usageId === null) return dropFile(chunk.id, key);
  const { storage } = getPorts();
  let bytes: Uint8Array | null;
  try {
    bytes = await storage.get(key);
  } catch (error) {
    stop(error);
    await returnUsage(usageId);
    await releaseChunk(chunk.id, false);
    return;
  }
  const listened = bytes && (await listen(bytes));
  if (!bytes || !listened) {
    // Gone, not a recording, or one no honest extension makes: never sent to the AI.
    await returnUsage(usageId);
    return giveUp(chunk);
  }
  let segments: ReturnType<typeof cleanSegments> = [];
  try {
    if (hasSound(listened)) {
      if (!(await payInFull(chunk, usageId, listened.seconds, now))) {
        await returnUsage(usageId);
        return dropFile(chunk.id, key);
      }
      const heard = await speechToText.write(bytes, listened);
      segments = cleanSegments(
        { startMs: chunk.startMs ?? 0, durationMs: chunk.durationMs ?? 0 },
        heard,
        (segment) => isTiedToSpeech(listened, segment),
      );
    } else {
      // Not asked, so not paid for. The piece counts as written up, with nothing said in it.
      await returnUsage(usageId);
    }
  } catch (error) {
    const kind = error instanceof LlmError ? error.kind : null;
    if (kind === 'invalid_output' || kind === 'timeout' || kind === 'rejected_input') {
      // A bad answer is asked for again now. A slow or refusing service gets a rest first: a
      // refusal can be our mistake or theirs, and the audio is not thrown away for one.
      const isLast = chunk.attemptCount + 1 >= CHUNK_ATTEMPTS;
      if (kind !== 'invalid_output' && !isLast) stop(error);
      if (isLast) await giveUp(chunk, true);
      else await releaseChunk(chunk.id, true);
      return;
    }
    stop(error);
    await returnUsage(usageId);
    await releaseChunk(chunk.id, false);
    return;
  }
  const isSaved = await inSqlTransaction(async (tx) => {
    // Deleted or timed out while the AI was listening: then these words are not kept.
    const session = await lockSession(tx, sessionId);
    if (session?.status !== 'processing') return false;
    if (!(await markTranscribed(tx, chunk.id))) return false;
    await insertSegments(tx, sessionId, chunk, segments);
    return true;
  });
  if (isSaved) await dropFile(chunk.id, key);
}

/** Close the transcript once no piece is waiting. Safe to call at any time. */
export async function settle(
  sessionId: number,
  options: { now?: Date; expire?: boolean } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const needsNotes = await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (session?.status !== 'processing') return false;
    if (options.expire) await expireChunksOf(tx, sessionId);
    const chunks = await listChunks(tx, sessionId);
    if (chunks.some((chunk) => chunk.status === 'stored' || chunk.status === 'uploading')) {
      return false;
    }
    const isReady = chunks.some((chunk) => chunk.status === 'transcribed');
    // Uncertain words are shown, and are nothing to take notes from.
    const hasWords =
      isReady && (await listSegments(sessionId, tx)).some((segment) => !segment.isUncertain);
    await settleTranscript(tx, sessionId, {
      status: isReady ? 'ready' : 'failed',
      summaryStatus: hasWords ? 'pending' : isReady ? 'skipped' : 'none',
      now,
    });
    return hasWords;
  });
  if (needsNotes) await enqueueUnique(NOTETAKER_SUMMARY_JOB, { sessionId });
}

export async function runTranscription(
  sessionId: number,
  options: TranscribeOptions = {},
): Promise<void> {
  const startedAt = Date.now();
  const isOver = () => Date.now() - startedAt > RUN_BUDGET_MS || options.signal?.aborted === true;
  const failures: unknown[] = [];
  let isUnfinished = false;
  const lane = async () => {
    while (failures.length === 0) {
      if (isOver()) {
        isUnfinished = true;
        return;
      }
      const taken = await take(sessionId, options.now ?? new Date());
      if (!taken) return;
      if (failures.length > 0 && taken.usageId !== null) {
        await returnUsage(taken.usageId);
        await releaseChunk(taken.chunk.id, false);
        return;
      }
      await writeUp(
        sessionId,
        taken,
        options.now ?? new Date(),
        (error) => void failures.push(error),
        options.speechToText ?? onServer,
      );
    }
  };
  await Promise.all(
    Array.from({ length: options.atOnce ?? TRANSCRIBE_AT_ONCE }, () =>
      lane().catch((error: unknown) => void failures.push(error)),
    ),
  );
  await settle(sessionId, { now: options.now });
  // The queue waits longer after each failure, and the upkeep run books new tries after that.
  if (failures.length > 0) throw failures[0];
  if (isUnfinished) await enqueueUnique(NOTETAKER_TRANSCRIBE_JOB, { sessionId });
}
