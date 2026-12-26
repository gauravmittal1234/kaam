import { finishRequestSchema } from '@/modules/notetaker/contract';
import { refuse } from '@/modules/notetaker/failure';
import { readJson, tokenRoute } from '@/modules/notetaker/http';
import { finishRecording, sessionIdFrom } from '@/modules/notetaker/sessions';

/** The recording is over: say what is missing and start writing it up. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  return tokenRoute('notetaker.finish_failed', request, async ({ userId }) => {
    const sessionId = sessionIdFrom((await params).sessionId);
    const body = finishRequestSchema.safeParse(await readJson(request));
    if (!body.success) throw refuse.invalid();
    return finishRecording(userId, sessionId, body.data);
  });
}
