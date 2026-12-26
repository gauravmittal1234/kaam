import { getConfig } from '@/lib/config';
import { preflight } from '@/lib/http/site-post';
import { askToLeave } from '@/modules/waitlist';
import { answerSitePost } from '../answer';

/** "Leave the list" on the public website: sends the link to the address, if it is here. */
export function OPTIONS(request: Request): Response {
  return preflight(request, getConfig().waitlist.siteOrigin);
}

export async function POST(request: Request): Promise<Response> {
  return answerSitePost(request, 'waitlist.leave_failed', (input, ip) => askToLeave(input, { ip }));
}
