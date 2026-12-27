import { dispositionFor, getPublicResumeFile } from '@/modules/resumes';
import { noPageHtml } from '@/modules/resumes/public-html';
import { headersFor, tooMany } from '../answer';

/** The PDF of a public resume: the copy made when the page was published. */
export async function GET(
  request: Request,
  context: { params: Promise<{ address: string }> },
): Promise<Response> {
  const refused = tooMany(request);
  if (refused) return refused;
  const file = await getPublicResumeFile((await context.params).address.toLowerCase());
  if (!file) {
    return new Response(noPageHtml(request.headers.get('x-nonce')), {
      status: 404,
      headers: headersFor('text/html; charset=utf-8', false),
    });
  }
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      // Never listed on its own: a copy in a search engine would outlive the page.
      ...headersFor('application/pdf', false),
      'Content-Disposition': dispositionFor(file.name),
    },
  });
}
