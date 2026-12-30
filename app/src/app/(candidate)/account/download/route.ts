import { requireRole } from '@/lib/auth';
import { errorResponse } from '@/lib/http/api';
import { downloadOf } from '@/modules/resumes';
import { makeCopy } from './copy';

/** The caller's own things as one file. Nobody else's can be named, and no copy is kept. */
export async function GET(): Promise<Response> {
  try {
    const copy = await makeCopy(await requireRole('candidate'));
    return downloadOf({
      name: 'My Rolish data.json',
      type: 'application/json; charset=utf-8',
      bytes: new TextEncoder().encode(JSON.stringify(copy, null, 2)),
    });
  } catch (error) {
    return errorResponse(error, 'account.copy_failed');
  }
}
