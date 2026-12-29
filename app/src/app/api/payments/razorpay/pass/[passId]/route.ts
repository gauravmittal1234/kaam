import { getConfig } from '@/lib/config';
import { parseId, readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { finishPassReturn } from '@/modules/plans';

/**
 * Where Razorpay's page sends the browser after a try to pay for a pass. As for sessions
 * (`../../return`): nobody is signed in here, nothing is shown, and a signed return only leads to
 * a look at Razorpay's own records. The page it goes on to checks who is asking.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ passId: string }> },
): Promise<Response> {
  const passId = parseId((await params).passId);
  let page = '/';
  if (passId) {
    try {
      const body = await readBodyWithin(request, { maxBytes: 32 * 1024, tooBig: 'Too large.' });
      const form = new URLSearchParams(new TextDecoder().decode(body));
      page = await finishPassReturn(passId, Object.fromEntries(form));
    } catch (error) {
      getLogger().error('payments.return_failed', { passId, err: error });
    }
  }
  return new Response(null, {
    status: 303,
    headers: { Location: `${getConfig().appUrl}${page}`, 'Cache-Control': 'private, no-store' },
  });
}
