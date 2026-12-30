import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, readUpload } from '@/lib/http/api';
import { makeUsualFile, saveUsualFile } from '@/modules/apply';
import { PROFILE_RESUME_MAX_BYTES } from '@/modules/apply/runner-contract';
import { downloadOf } from '@/modules/resumes';

/** The caller's own usual resume, the one that goes back on their Naukri profile. */
export async function GET(): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const file = await makeUsualFile(user.id);
    if (!file) throw errors.notFound('That file was not found.');
    return downloadOf(file);
  } catch (error) {
    return errorResponse(error, 'apply.usual_file_failed');
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { file } = await readUpload(request, 'resume', {
      maxBytes: PROFILE_RESUME_MAX_BYTES,
      tooBig: 'Naukri takes files under 2 MB. Choose a smaller one.',
    });
    if (!file) throw errors.validation('Choose a PDF file.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    return Response.json(await saveUsualFile(user.id, { name: file.name, bytes }));
  } catch (error) {
    return errorResponse(error, 'apply.usual_file_failed');
  }
}
