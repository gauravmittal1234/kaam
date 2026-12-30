import { pageRoute } from '@/modules/notetaker/http';
import { deleteRecording, sessionIdFrom } from '@/modules/notetaker/sessions';

/** Throw a recording away, also while it runs. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  return pageRoute('notetaker.page_delete_failed', request, async ({ userId }) => {
    await deleteRecording(userId, sessionIdFrom((await params).sessionId));
    return { deleted: true };
  });
}
