import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse } from '@/lib/http/api';
import { downloadOf, FILE_KINDS, makeResumeFile } from '@/modules/resumes';

const kindSchema = z.enum(FILE_KINDS);

/** The caller's own resume as a PDF, a Word file or plain text. Nobody else's can be named. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const kind = kindSchema.safeParse((await context.params).kind);
    const file = kind.success ? await makeResumeFile(user.id, kind.data) : null;
    if (!file) throw errors.notFound('That file was not found.');
    return downloadOf(file);
  } catch (error) {
    return errorResponse(error, 'resume.download_failed');
  }
}
