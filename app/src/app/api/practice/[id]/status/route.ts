import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, json, parseId } from '@/lib/http/api';
import { getPractice } from '@/modules/practice';

/** Polled while the answers are read. Says only how far it is; anyone else's is a 404. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const id = parseId((await context.params).id);
    const session = id === null ? null : await getPractice(user.id, id);
    if (!session) throw errors.notFound('That practice was not found.');
    return json({ status: session.status });
  } catch (error) {
    return errorResponse(error, 'practice.status_failed');
  }
}
