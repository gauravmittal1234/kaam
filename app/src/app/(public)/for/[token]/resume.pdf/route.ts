import { getPublicFitFile } from '@/modules/fit';
import { dispositionFor } from '@/modules/resumes';
import { mayAsk } from '../limit';

const plain = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

/** The resume added to a page for one job: the copy made when the page was published. */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  if (!mayAsk(request.headers)) {
    return new Response('Too many requests. Wait a minute and try again.', {
      status: 429,
      headers: { ...plain, 'Retry-After': '60' },
    });
  }
  const file = await getPublicFitFile((await context.params).token);
  if (!file) return new Response('Not found', { status: 404, headers: plain });
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      ...plain,
      'Content-Type': 'application/pdf',
      'Content-Disposition': dispositionFor(file.name),
    },
  });
}
