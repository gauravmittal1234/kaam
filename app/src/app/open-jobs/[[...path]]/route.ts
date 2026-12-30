import { answerJobPages } from '@/modules/job-pages';

export const dynamic = 'force-dynamic';

/**
 * The public job pages. Drawn here and passed through by the website's server, so that they
 * stand on the website's address: see docs/SERVER.md. A route and not a page of the app, because
 * a page cannot answer 410, and because a reader needs none of the app's code to read a list.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return answerJobPages(request, (await params).path ?? []);
}
