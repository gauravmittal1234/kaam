import { tokenRoute } from '@/modules/notetaker/http';
import { receiveChunk, type ChunkParams } from '@/modules/notetaker/receive';

/** One piece of audio from a connected browser. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<ChunkParams> },
): Promise<Response> {
  return tokenRoute('notetaker.chunk_failed', request, async ({ userId }) =>
    receiveChunk(request, userId, await params),
  );
}
