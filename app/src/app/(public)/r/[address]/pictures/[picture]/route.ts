import { getPublicResumePicture } from '@/modules/resumes';
import { headersFor, tooManyPictures } from '../../answer';

/** A picture in a story on a public resume, while the page is up and shows it. */
export async function GET(
  request: Request,
  context: { params: Promise<{ address: string; picture: string }> },
): Promise<Response> {
  const refused = tooManyPictures(request);
  if (refused) return refused;
  const { address, picture } = await context.params;
  const bytes = await getPublicResumePicture(address.toLowerCase(), picture);
  if (!bytes) {
    return new Response('There is no picture here.', {
      status: 404,
      headers: headersFor('text/plain; charset=utf-8', false),
    });
  }
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: headersFor('image/jpeg', false),
  });
}
