import { listInterviews } from '@/modules/notetaker';
import { tokenRoute } from '@/modules/notetaker/http';

/** The interviews a recording can be linked to: company and role names only. */
export async function GET(request: Request): Promise<Response> {
  return tokenRoute('notetaker.interviews_failed', request, async ({ userId }) => ({
    interviews: await listInterviews(userId),
  }));
}
