import { requireUser } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { fileResponse } from '@/lib/http/range';
import { assertVerifiedHiring } from '@/modules/hiring';
import { getCalendarFile } from '@/modules/interviews';

/**
 * The calendar file of one interview, for the candidate or for a verified hiring user of
 * the company. Anyone else's interview, one with no time yet and a malformed id all
 * answer 404.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireUser();
    const id = parseId((await params).id);
    const reader =
      user.kind === 'hiring'
        ? ({ kind: 'hiring', actor: assertVerifiedHiring(user) } as const)
        : ({ kind: 'candidate', userId: user.id } as const);
    const file = id === null ? null : await getCalendarFile(reader, id);
    if (!file) throw errors.notFound();
    return fileResponse(request, {
      bytes: new TextEncoder().encode(file),
      contentType: 'text/calendar; charset=utf-8',
      disposition: 'attachment',
      fileName: 'interview.ics',
    });
  } catch (error) {
    return errorResponse(error, 'interviews.calendar_failed');
  }
}
