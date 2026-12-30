import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { fileResponse } from '@/lib/http/range';
import { getNotes } from '@/modules/notetaker';
import { COPY_PARTS, copyOf } from '@/modules/notetaker/copy';
import { copyAsPdf } from '@/modules/notetaker/copy-pdf';

/** The caller's own notes as a PDF, with the parts they picked. Anyone else's answer 404. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ notesId: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const id = parseId((await params).notesId);
    const notes = id === null ? null : await getNotes(user.id, id);
    if (!notes) throw errors.notFound('Those notes were not found.');
    const wanted = new URL(request.url).searchParams.getAll('part');
    const copy = copyOf(
      notes,
      COPY_PARTS.filter((part) => wanted.includes(part)),
    );
    if (copy.sections.length === 0) throw errors.validation('Pick at least one part.');
    return fileResponse(request, {
      bytes: await copyAsPdf(copy),
      contentType: 'application/pdf',
      disposition: 'attachment',
      fileName: 'interview-notes.pdf',
    });
  } catch (error) {
    return errorResponse(error, 'notetaker.pdf_failed');
  }
}
