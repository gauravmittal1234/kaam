import { getPublicResume, pageAddressUrl } from '@/modules/resumes';
import { publicResumeHtml } from '@/modules/resumes/public-html';
import { headersFor, tooMany } from './answer';
import { noPageHtml } from './no-page';

const HTML = 'text/html; charset=utf-8';

/** A resume its owner put on the web. Open to anyone, counts nobody, and sets no cookie. */
export async function GET(
  request: Request,
  context: { params: Promise<{ address: string }> },
): Promise<Response> {
  const refused = tooMany(request);
  if (refused) return refused;
  const address = (await context.params).address.toLowerCase();
  const nonce = request.headers.get('x-nonce');
  const resume = await getPublicResume(address);
  if (!resume) {
    return new Response(noPageHtml(nonce), { status: 404, headers: headersFor(HTML, false) });
  }
  return new Response(publicResumeHtml(resume, { url: pageAddressUrl(address), nonce }), {
    headers: headersFor(HTML, resume.isListed),
  });
}
