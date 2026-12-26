import { tokenRoute } from '@/modules/notetaker/http';
import { deleteRecording, sessionIdFrom } from '@/modules/notetaker/sessions';

/** "Delete this recording": the audio, the transcript and the notes, at once. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  return tokenRoute('notetaker.delete_failed', request, async ({ userId }) => {
    await deleteRecording(userId, sessionIdFrom((await params).sessionId));
    return { deleted: true };
  });
}
