import { getPublicResumePhoto } from '@/modules/resumes';
import { headersFor, tooMany } from '../answer';

/** The photo on a public resume, while the page is up and has one. */
export async function GET(
  request: Request,
  context: { params: Promise<{ address: string }> },
): Promise<Response> {
  const refused = tooMany(request);
  if (refused) return refused;
  const photo = await getPublicResumePhoto((await context.params).address.toLowerCase());
  if (!photo) {
    return new Response('There is no photo here.', {
      status: 404,
      headers: headersFor('text/plain; charset=utf-8', false),
    });
  }
  return new Response(photo as Uint8Array<ArrayBuffer>, {
    headers: headersFor('image/jpeg', false),
  });
}
