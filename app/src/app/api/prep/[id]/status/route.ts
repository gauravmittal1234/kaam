import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, json, parseId } from '@/lib/http/api';
import { getPrepStatus } from '@/modules/prep';

/**
 * Polled by the preparation page while a pack is being made. Says only
 * where the caller's own pack has got to; anyone else's is a 404.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const id = parseId((await context.params).id);
    const status = id === null ? null : await getPrepStatus(user.id, id);
    if (!status) throw errors.notFound('That preparation was not found.');
    return json(status);
  } catch (error) {
    return errorResponse(error, 'prep.status_failed');
  }
}
