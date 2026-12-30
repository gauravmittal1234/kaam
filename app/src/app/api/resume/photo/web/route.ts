import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, readUpload } from '@/lib/http/api';
import {
  cropSchema,
  MAX_PHOTO_BYTES,
  readResumePhoto,
  removeWebPhoto,
  saveWebPhoto,
} from '@/modules/resumes';

/** The caller's own photo for their web resume. The one on a public page is at its address. */
const TOO_BIG = 'Choose a picture under 8 MB.';

export async function GET(): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const photo = await readResumePhoto(user.id, 'webPhotoKey');
    if (!photo) throw errors.notFound('There is no photo.');
    return new Response(photo as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, 'resume.web_photo_failed');
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { form, file } = await readUpload(request, 'photo', {
      maxBytes: MAX_PHOTO_BYTES,
      tooBig: TOO_BIG,
    });
    const crop = cropSchema.safeParse(Object.fromEntries(form));
    if (!file || !crop.success) throw errors.validation('Choose a picture.');
    await saveWebPhoto(user.id, new Uint8Array(await file.arrayBuffer()), crop.data);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'resume.web_photo_failed');
  }
}

/** It leaves the page that is up as well. */
export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    await removeWebPhoto(user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'resume.web_photo_failed');
  }
}
