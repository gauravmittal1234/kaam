import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse } from '@/lib/http/api';
import { makeJobFile, makeReadyFile } from '@/modules/apply';
import { downloadOf, FILE_KINDS } from '@/modules/resumes';

const partsSchema = z.object({
  roleId: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .transform(Number)
    .pipe(z.number().max(2_147_483_647)),
  /** `naukri`: the copy for their profile there, which everybody may read. */
  kind: z.enum([...FILE_KINDS, 'naukri']),
});

/** The caller's own resume, as it was made for one job. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ roleId: string; kind: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const parts = partsSchema.safeParse(await context.params);
    const file = parts.success
      ? parts.data.kind === 'naukri'
        ? await makeJobFile(user.id, parts.data.roleId)
        : await makeReadyFile(user.id, parts.data.roleId, parts.data.kind)
      : null;
    if (!file) throw errors.notFound('That file was not found.');
    return downloadOf(file);
  } catch (error) {
    return errorResponse(error, 'apply.download_failed');
  }
}
