'use server';

import { notFound } from 'next/navigation';
import { clientAddress } from '@/lib/auth';
import { isAppError, toPublicError } from '@/lib/errors';
import { RequestLimiter } from '@/lib/http/limit';
import { getLogger } from '@/lib/logger';
import { checkJob, isCheckOn, type CheckResult } from '@/modules/check';

export type CheckAnswer = { ok: true; result: CheckResult } | { ok: false; error: string };

const limiter = new RequestLimiter(20, 10 * 60_000);

/** No session is read. Nothing pasted is kept, and none of it is logged, even when this fails. */
export async function checkAction(text: string): Promise<CheckAnswer> {
  if (!isCheckOn()) notFound();
  if (!limiter.allows(await clientAddress()))
    return { ok: false, error: 'That is a lot of checks. Try again in ten minutes.' };
  try {
    return { ok: true, result: await checkJob(text) };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal')
      // The kind of fault alone: a message can repeat what was looked up.
      getLogger().error('check.failed', {
        reason: error instanceof Error ? error.name : 'unknown',
      });
    return { ok: false, error: toPublicError(error).message };
  }
}
