import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, parseId } from '@/lib/http/api';
import { CHANNELS, recordChannelOpened } from '@/modules/outreach';

/**
 * The caller opened LinkedIn or WhatsApp from one of their pitches. Only the channel's
 * name arrives here: no number, no address, no text.
 *
 * A request of its own and not a server action: the button takes the candidate to another
 * app, and the browser finishes this one (`keepalive`) even if the page goes away. Server
 * actions wait for one another, and a waiting one is lost when the page closes.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; channel: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const params = await context.params;
    const id = parseId(params.id);
    const channel = z.enum(CHANNELS).safeParse(params.channel);
    if (id === null || !channel.success) throw errors.notFound('That pitch was not found.');
    await recordChannelOpened(user.id, id, channel.data);
    return json({ recorded: true });
  } catch (error) {
    return errorResponse(error, 'outreach.channel_failed');
  }
}
