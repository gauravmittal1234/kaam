import { clientAddress } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { errorResponse } from '@/lib/http/api';
import { corsHeaders, isPlainForm, readSitePost } from '@/lib/http/site-post';

/**
 * Both waitlist endpoints: read the post from the website, do the work, and answer the same
 * whatever the address turned out to be. A plain form (no JavaScript) is sent on to a page.
 */
export async function answerSitePost(
  request: Request,
  event: string,
  work: (input: Record<string, unknown>, ip: string | null) => Promise<{ asked: true }>,
): Promise<Response> {
  const { appUrl, waitlist } = getConfig();
  const headers = corsHeaders(request, waitlist.siteOrigin);
  const goTo = (page: string) =>
    new Response(null, { status: 303, headers: { ...headers, Location: `${appUrl}${page}` } });
  const isForm = isPlainForm(request);
  try {
    const input = await readSitePost(request, waitlist.siteOrigin);
    const result = await work(input, await clientAddress());
    return isForm ? goTo('/waitlist/sent') : Response.json(result, { status: 202, headers });
  } catch (error) {
    const answer = errorResponse(error, event);
    if (isForm) return goTo('/waitlist/problem');
    for (const [name, value] of Object.entries(headers)) answer.headers.set(name, value);
    return answer;
  }
}
