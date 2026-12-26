import { checkEmployer } from '@/modules/notetaker';
import { employerCheckQuerySchema } from '@/modules/notetaker/contract';
import { refuse } from '@/modules/notetaker/failure';
import { tokenRoute } from '@/modules/notetaker/http';

/** Does the employer behind one of the caller's interviews forbid notetakers? */
export async function GET(request: Request): Promise<Response> {
  return tokenRoute('notetaker.employer_check_failed', request, async ({ userId }) => {
    const query = employerCheckQuerySchema.safeParse({
      interviewId: new URL(request.url).searchParams.get('interviewId'),
    });
    if (!query.success) throw refuse.invalid();
    return checkEmployer(userId, query.data.interviewId);
  });
}
