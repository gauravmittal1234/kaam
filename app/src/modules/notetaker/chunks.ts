import { createHash, randomBytes } from 'node:crypto';
import { inSqlTransaction } from '@/lib/db/tx';
import { getPorts } from '@/ports/registry';
import type { ChunkResponse, Track } from './contract';
import { NotetakerError, refuse } from './failure';
import { STORED_BYTES_LIMIT } from './limits';
import { tracksOf } from './page-contract';
import {
  confirmChunk,
  insertChunk,
  loadChunk,
  lockSession,
  removeChunkRow,
  storedBytesOf,
} from './queries';

export interface IncomingChunk {
  track: Track;
  seq: number;
  startMs: number;
  durationMs: number;
  sha256: string;
}

const closed = () =>
  new NotetakerError('session_closed', 'This recording is finished and takes no more audio.');

/**
 * May this piece be sent at all? Asked before the body is read, so nobody can make the
 * server read audio for a recording that is not theirs.
 */
export async function assertCanUpload(
  userId: number,
  sessionId: number,
  track: Track,
): Promise<void> {
  await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId, userId);
    if (!session || session.status === 'deleting') throw refuse.notFound();
    if (session.status !== 'recording') throw closed();
    if (!tracksOf(session).includes(track)) throw refuse.invalid();
  });
}

/**
 * Keep one piece of audio. The row comes first, so a file is never on disk without the
 * database knowing; the answer comes last, because the extension deletes its own copy the
 * moment it reads it. Safe to repeat at any point: the same piece has the same file name.
 */
export async function storeChunk(
  userId: number,
  sessionId: number,
  chunk: IncomingChunk,
  bytes: Uint8Array,
): Promise<ChunkResponse> {
  if (bytes.length === 0 || createHash('sha256').update(bytes).digest('hex') !== chunk.sha256) {
    throw refuse.invalid();
  }
  const planned = await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId, userId);
    if (!session || session.status === 'deleting') throw refuse.notFound();
    if (session.status !== 'recording') throw closed();
    if (!tracksOf(session).includes(chunk.track)) throw refuse.invalid();
    const existing = await loadChunk(tx, sessionId, chunk.track, chunk.seq);
    if (existing) {
      if (existing.sha256 !== chunk.sha256) {
        throw new NotetakerError(
          'chunk_conflict',
          'Other audio is already stored under this number.',
        );
      }
      return { key: existing.storageKey, isStored: existing.status !== 'uploading' };
    }
    if ((await storedBytesOf(tx, userId)) + bytes.length > STORED_BYTES_LIMIT) {
      // Space comes back as recordings are written up, so the extension should try again.
      throw new NotetakerError('rate_limited', 'Too much audio is waiting to be written up.');
    }
    const key = `notetaker/${sessionId}/${chunk.track}-${chunk.seq}-${randomBytes(12).toString('hex')}.webm`;
    await insertChunk(tx, sessionId, chunk, bytes.length, key);
    return { key, isStored: false };
  });
  if (planned.isStored || !planned.key) return { received: true, duplicate: true };

  const { storage } = getPorts();
  await storage.put(planned.key, bytes, { contentType: 'audio/webm', overwrite: true });

  // The recording may have been finished or deleted while the file was being written.
  const outcome = await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId, userId);
    const row = session ? await loadChunk(tx, sessionId, chunk.track, chunk.seq) : null;
    if (!session || session.status === 'deleting' || !row) return 'gone' as const;
    if (row.status === 'uploading') {
      if (session.status === 'recording') {
        await confirmChunk(tx, row.id, new Date());
        return 'stored' as const;
      }
      await removeChunkRow(tx, row.id);
      return 'closed' as const;
    }
    // Another copy of this request won. Its file is ours too, unless it is already used up.
    if (row.status === 'stored') return 'duplicate' as const;
    return row.status === 'missing' ? ('closed' as const) : ('used' as const);
  });
  if (outcome === 'stored') return { received: true, duplicate: false };
  if (outcome === 'duplicate') return { received: true, duplicate: true };
  await storage.remove(planned.key);
  if (outcome === 'used') return { received: true, duplicate: true };
  throw outcome === 'gone' ? refuse.notFound() : closed();
}
