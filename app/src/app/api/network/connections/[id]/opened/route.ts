import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, parseId } from '@/lib/http/api';
import { recordLinkedInOpened } from '@/modules/network';

/**
 * The caller pressed "Copy message and open LinkedIn" for one of their connections. Rolish
 * sent nothing, and only the time is kept. A request of its own and not a server action, so
 * the browser finishes it (`keepalive`) even when the page goes away.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const id = parseId((await context.params).id);
    if (id === null) throw errors.notFound('That connection was not found.');
    await recordLinkedInOpened(user.id, id);
    return json({ recorded: true });
  } catch (error) {
    return errorResponse(error, 'network.opened_failed');
  }
}
