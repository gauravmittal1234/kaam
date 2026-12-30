import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse } from '@/lib/http/api';
import { readStoryPicture, removeStoryPicture } from '@/modules/resumes';

type Context = { params: Promise<{ picture: string }> };

/** One of the caller's own pictures. Those on a public page are at its address. */
export async function GET(_request: Request, context: Context): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const bytes = await readStoryPicture(user.id, (await context.params).picture);
    if (!bytes) throw errors.notFound('There is no such picture.');
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'image/jpeg',
        // The name changes with the picture, so the same one is never asked for twice.
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, 'resume.picture_failed');
  }
}

/** It leaves the page that is up as well. */
export async function DELETE(request: Request, context: Context): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    await removeStoryPicture(user.id, (await context.params).picture);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'resume.picture_failed');
  }
}
