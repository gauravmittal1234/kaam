import { pageRoute } from '@/modules/notetaker/http';
import { receiveChunk, type ChunkParams } from '@/modules/notetaker/receive';

/** One piece of audio from a Rolish page. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<ChunkParams> },
): Promise<Response> {
  return pageRoute('notetaker.page_chunk_failed', request, async ({ userId }) =>
    receiveChunk(request, userId, await params),
  );
}
