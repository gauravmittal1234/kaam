import { getConfig } from '@/lib/config';
import { preflight } from '@/lib/http/site-post';
import { joinWaitlist } from '@/modules/waitlist';
import { answerSitePost } from './answer';

/** The early-access form on the public website. */
export function OPTIONS(request: Request): Response {
  return preflight(request, getConfig().waitlist.siteOrigin);
}

export async function POST(request: Request): Promise<Response> {
  return answerSitePost(request, 'waitlist.join_failed', (input, ip) =>
    joinWaitlist(input, { ip }),
  );
}
