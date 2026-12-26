import { requireRole } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * Run a server action as the signed-in candidate. The user comes from the session,
 * never from the browser. Failures come back as a plain message, never a thrown error.
 */
export async function asCandidate<T extends object>(
  event: string,
  work: (user: User) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const user = await requireRole('candidate');
    return { ok: true, ...(await work(user)) };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') getLogger().error(event, { err: error });
    return { ok: false, error: toPublicError(error).message };
  }
}
