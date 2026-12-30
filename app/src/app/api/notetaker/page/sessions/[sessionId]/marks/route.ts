import { addMark } from '@/modules/notetaker';
import { refuse } from '@/modules/notetaker/failure';
import { pageRoute, readJson } from '@/modules/notetaker/http';
import { markSchema } from '@/modules/notetaker/page-contract';
import { sessionIdFrom } from '@/modules/notetaker/sessions';

/** A note the person types while it records. Sending it twice keeps one. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  return pageRoute('notetaker.page_mark_failed', request, async ({ userId }) => {
    const sessionId = sessionIdFrom((await params).sessionId);
    const mark = markSchema.safeParse(await readJson(request));
    if (!mark.success) throw refuse.invalid();
    await addMark(userId, sessionId, mark.data);
    return { saved: true };
  });
}
