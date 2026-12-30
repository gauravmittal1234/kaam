import { assertCanUpload, storeChunk } from './chunks';
import { chunkHeadersSchema, chunkParamsSchema, idempotencyKey, LIMITS } from './contract';
import { NotetakerError, refuse } from './failure';
import { readBytes } from './http';
import { sessionIdFrom } from './sessions';

export type ChunkParams = { sessionId: string; track: string; seq: string };

const tooLarge = () => new NotetakerError('chunk_too_large', 'That piece of audio is over 5 MB.');

/**
 * One piece of audio, from the extension or from a Rolish page. The body is read only once
 * everything else about it is in order.
 */
export async function receiveChunk(request: Request, userId: number, raw: ChunkParams) {
  // Past the last number a track may have. The schema would only call it malformed.
  if (/^\d{1,9}$/.test(raw.seq) && Number(raw.seq) >= LIMITS.maxChunksPerTrack) {
    throw new NotetakerError('limit_reached', 'This recording has reached four hours.');
  }
  const place = chunkParamsSchema.safeParse(raw);
  const headers = chunkHeadersSchema.safeParse(Object.fromEntries(request.headers));
  if (!place.success || !headers.success) throw refuse.invalid();
  const { track, seq } = place.data;
  if (headers.data['idempotency-key'] !== idempotencyKey(place.data.sessionId, track, seq)) {
    throw refuse.invalid();
  }
  const sessionId = sessionIdFrom(place.data.sessionId);
  await assertCanUpload(userId, sessionId, track);
  return storeChunk(
    userId,
    sessionId,
    {
      track,
      seq,
      startMs: headers.data['x-chunk-start-ms'],
      durationMs: headers.data['x-chunk-duration-ms'],
      sha256: headers.data['x-chunk-sha256'],
    },
    await readBytes(request, LIMITS.maxChunkBytes, tooLarge),
  );
}
