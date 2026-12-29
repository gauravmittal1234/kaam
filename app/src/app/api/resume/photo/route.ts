import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, readUpload } from '@/lib/http/api';
import {
  MAX_PHOTO_BYTES,
  readResumePhoto,
  removeResumePhoto,
  saveResumePhoto,
} from '@/modules/resumes';

/** The caller's own photo for their resume. Nobody else's can be named. */
const TOO_BIG = 'Choose a picture under 8 MB.';

export async function GET(): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const photo = await readResumePhoto(user.id);
    if (!photo) throw errors.notFound('There is no photo.');
    return new Response(photo as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, 'resume.photo_failed');
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { file } = await readUpload(request, 'photo', {
      maxBytes: MAX_PHOTO_BYTES,
      tooBig: TOO_BIG,
    });
    if (!file) throw errors.validation('Choose a picture.');
    await saveResumePhoto(user.id, new Uint8Array(await file.arrayBuffer()));
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'resume.photo_failed');
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    await removeResumePhoto(user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'resume.photo_failed');
  }
}
