import { refuse } from '@/modules/notetaker/failure';
import { pageRoute, readJson } from '@/modules/notetaker/http';
import { asSessionRequest, pageSessionSchema } from '@/modules/notetaker/page-contract';
import { consentRequired, createRecording } from '@/modules/notetaker/sessions';

/** Start a recording from a Rolish page. Without a valid consent record there is none. */
export async function POST(request: Request): Promise<Response> {
  return pageRoute('notetaker.page_create_failed', request, async ({ userId }) => {
    const body = pageSessionSchema.safeParse(await readJson(request));
    if (!body.success) {
      throw body.error.issues.some((issue) => issue.path[0] === 'consent')
        ? consentRequired()
        : refuse.invalid();
    }
    const { source, setting } = body.data;
    return createRecording(userId, asSessionRequest(body.data), { source, setting });
  });
}
