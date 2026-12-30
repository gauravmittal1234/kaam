import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, readUpload } from '@/lib/http/api';
import { MAX_PHOTO_BYTES, saveStoryPicture } from '@/modules/resumes';

/** A picture for one of the caller's own work stories. The answer names it for the story. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { file } = await readUpload(request, 'picture', {
      maxBytes: MAX_PHOTO_BYTES,
      tooBig: 'Choose a picture under 8 MB.',
    });
    if (!file) throw errors.validation('Choose a picture.');
    const kept = await saveStoryPicture(user.id, new Uint8Array(await file.arrayBuffer()));
    return Response.json(kept, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error, 'resume.picture_failed');
  }
}
