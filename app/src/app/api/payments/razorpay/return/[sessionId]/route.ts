import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { parseId, readBodyWithin } from '@/lib/http/api';
import { finishReturn } from '@/modules/insiders';

/**
 * Where Razorpay's page sends the browser after a try to pay. The browser is not signed in here:
 * the request comes from another site, so its cookie stays behind. Nothing is shown and nothing
 * is taken from it on trust: a signed return books a look at Razorpay's own records, and then the
 * browser goes on to the session page, which checks who is asking.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  const sessionId = parseId((await params).sessionId);
  let result = 'failed';
  if (sessionId) {
    try {
      const body = await readBodyWithin(request, { maxBytes: 32 * 1024, tooBig: 'Too large.' });
      const form = new URLSearchParams(new TextDecoder().decode(body));
      result = await finishReturn(sessionId, Object.fromEntries(form));
    } catch (error) {
      getLogger().error('payments.return_failed', { sessionId, err: error });
      result = 'checking';
    }
  }
  const page = sessionId
    ? `/insiders/sessions/${sessionId}?payment=${result}`
    : '/insiders/sessions';
  return new Response(null, {
    status: 303,
    headers: { Location: `${getConfig().appUrl}${page}`, 'Cache-Control': 'private, no-store' },
  });
}
