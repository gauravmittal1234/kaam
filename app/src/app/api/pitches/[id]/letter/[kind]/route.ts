import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { getLetterFile } from '@/modules/doors';
import { downloadOf } from '@/modules/resumes';

/** The cover letter of the caller's own pitch, as a PDF or a Word file. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; kind: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const { id, kind } = await context.params;
    const pitchId = parseId(id);
    const isKnown = kind === 'pdf' || kind === 'docx';
    // Someone else's pitch answers exactly like one that does not exist.
    const file = isKnown && pitchId !== null ? await getLetterFile(user.id, pitchId, kind) : null;
    if (!file) throw errors.notFound('That file was not found.');
    return downloadOf(file);
  } catch (error) {
    return errorResponse(error, 'doors.letter_failed');
  }
}
