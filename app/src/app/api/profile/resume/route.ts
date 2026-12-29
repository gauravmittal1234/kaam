import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, readUpload } from '@/lib/http/api';
import { LIMITS, submitResumeFile } from '@/modules/profile';

const TOO_BIG = 'That file is over 5 MB. Add a smaller one, or paste the text.';

/** Upload a resume, PDF or Word. Its name and declared type are ignored: its content decides. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { file } = await readUpload(request, 'file', {
      // Room for the multipart wrapping around a file of the largest allowed size.
      maxBytes: LIMITS.resumeFileBytes + 64 * 1024,
      tooBig: TOO_BIG,
    });
    if (!file) throw errors.validation('Choose a PDF or Word file to upload.');
    if (file.size > LIMITS.resumeFileBytes) throw errors.validation(TOO_BIG);
    await submitResumeFile(user.id, new Uint8Array(await file.arrayBuffer()));
    return json({ ok: true }, 201);
  } catch (error) {
    return errorResponse(error, 'resume.upload_failed');
  }
}
