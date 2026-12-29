'use server';

import { notFound } from 'next/navigation';
import { clientAddress } from '@/lib/auth';
import { isAppError, toPublicError } from '@/lib/errors';
import { RequestLimiter } from '@/lib/http/limit';
import { getLogger } from '@/lib/logger';
import { isPreviewOn, searchRoles, type PreviewRole } from '@/modules/preview';

export interface PreviewState {
  roles: PreviewRole[] | null;
  /** When none fits: the nearest, each with what is different. */
  near: PreviewRole[];
  error: string | null;
  /** What was typed, so that the form keeps it. It goes back to the same browser only. */
  typed: { kind: string; years: string; place: string; pay: string };
}

const limiter = new RequestLimiter(20, 10 * 60_000);
const textOf = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.slice(0, 100) : '';
};

/** No session is read and nothing typed is kept or logged. */
export async function previewAction(
  _previous: PreviewState,
  form: FormData,
): Promise<PreviewState> {
  if (!isPreviewOn()) notFound();
  const typed = {
    kind: textOf(form, 'kind'),
    years: textOf(form, 'years'),
    place: textOf(form, 'place'),
    pay: textOf(form, 'pay'),
  };
  if (!limiter.allows(await clientAddress())) {
    return {
      roles: null,
      near: [],
      error: 'That is a lot of searches. Try again in ten minutes.',
      typed,
    };
  }
  try {
    return { ...(await searchRoles(typed)), error: null, typed };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal')
      getLogger().error('preview.failed', { err: error });
    return { roles: null, near: [], error: toPublicError(error).message, typed };
  }
}
