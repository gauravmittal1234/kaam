import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, readUpload } from '@/lib/http/api';
import { MAX_LINKEDIN_BYTES, MAX_LINKEDIN_FILES, submitLinkedInExport } from '@/modules/profile';

const TOO_BIG = 'That is over 15 MB. Upload only Profile, Positions, Education and Skills.';

/**
 * A candidate's own LinkedIn export: the ZIP, or some of the CSV files in it. It is read in
 * memory by plain rules into a draft for them to check, and dropped. Names and declared types
 * are ignored; what counts is what is inside.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { form } = await readUpload(request, 'file', {
      maxBytes: MAX_LINKEDIN_BYTES + 64 * 1024,
      tooBig: TOO_BIG,
    });
    const files = form.getAll('file').filter((value) => value instanceof File);
    if (files.length > MAX_LINKEDIN_FILES) {
      throw errors.validation(`Choose at most ${MAX_LINKEDIN_FILES} files.`);
    }
    if (files.reduce((total, file) => total + file.size, 0) > MAX_LINKEDIN_BYTES) {
      throw errors.validation(TOO_BIG);
    }
    const bytes = await Promise.all(
      files.map(async (file) => new Uint8Array(await file.arrayBuffer())),
    );
    return json({ ok: true, ...(await submitLinkedInExport(user.id, bytes)) }, 201);
  } catch (error) {
    return errorResponse(error, 'profile.linkedin_failed');
  }
}
