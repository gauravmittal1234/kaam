import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import {
  assertBodyWithin,
  assertSameOrigin,
  errorResponse,
  json,
  readUpload,
} from '@/lib/http/api';
import { LIMITS, submitResumePdf } from '@/modules/profile';

const TOO_BIG = 'That file is over 5 MB. Upload a smaller PDF.';

/** Upload a resume PDF. The file's own name is ignored; its type and size are checked. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    // Room for the multipart wrapping around a file of the largest allowed size.
    assertBodyWithin(request, LIMITS.resumePdfBytes + 64 * 1024, TOO_BIG);
    const { file } = await readUpload(request, 'file');
    if (!file) throw errors.validation('Choose a PDF file to upload.');
    if (file.size > LIMITS.resumePdfBytes) throw errors.validation(TOO_BIG);
    await submitResumePdf(user.id, new Uint8Array(await file.arrayBuffer()), file.type);
    return json({ ok: true }, 201);
  } catch (error) {
    return errorResponse(error, 'resume.upload_failed');
  }
}
