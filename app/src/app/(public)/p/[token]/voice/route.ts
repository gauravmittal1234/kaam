import { fileResponse } from '@/lib/http/range';
import { readPageVoice } from '@/modules/outreach';

export const dynamic = 'force-dynamic';

/**
 * The voice intro of a live pitch page that was approved with one. Anyone with the page's
 * address may play it; a page that is off or unknown answers "not found".
 */
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const audio = await readPageVoice(token);
  if (!audio) return new Response('Not found', { status: 404 });
  const response = fileResponse(request, { ...audio, disposition: 'inline' });
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return response;
}
