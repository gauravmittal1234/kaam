import { createSessionRequestSchema } from '@/modules/notetaker/contract';
import { refuse } from '@/modules/notetaker/failure';
import { readJson, tokenRoute } from '@/modules/notetaker/http';
import { consentRequired, createRecording } from '@/modules/notetaker/sessions';

/** Start a recording. Without a valid consent record there is none. */
export async function POST(request: Request): Promise<Response> {
  return tokenRoute('notetaker.create_failed', request, async ({ userId }) => {
    const body = createSessionRequestSchema.safeParse(await readJson(request));
    if (!body.success) {
      throw body.error.issues.some((issue) => issue.path[0] === 'consent')
        ? consentRequired()
        : refuse.invalid();
    }
    return createRecording(userId, body.data);
  });
}
