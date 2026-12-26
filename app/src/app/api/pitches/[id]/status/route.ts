import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, json, parseId } from '@/lib/http/api';
import { getPitchStatus } from '@/modules/pitch';

/**
 * Polled by the pitch screen while a pitch is being drafted or re-checked. Says only
 * where the caller's own pitch has got to; anyone else's pitch is a 404.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const id = parseId((await context.params).id);
    const status = id === null ? null : await getPitchStatus(user.id, id);
    if (!status) throw errors.notFound('That pitch was not found.');
    return json(status);
  } catch (error) {
    return errorResponse(error, 'pitch.status_failed');
  }
}
