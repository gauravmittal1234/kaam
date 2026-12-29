import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, parseId, readBodyWithin } from '@/lib/http/api';
import { saveCheckProgress } from '@/modules/profile';

/** How far they got with checking, sent by a page as it closes. An action would be cut off. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const id = parseId((await params).id);
    if (id === null) throw errors.notFound();
    const bytes = await readBodyWithin(request, {
      maxBytes: 256 * 1024,
      tooBig: 'That could not be kept.',
    });
    await saveCheckProgress(user.id, id, parse(new TextDecoder().decode(bytes)));
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error, 'profile.check_not_kept');
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
