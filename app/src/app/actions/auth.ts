'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  SIGN_IN_PATH,
  clearCameBy,
  clearSessionCookie,
  clearSharedJob,
  clearSignInToken,
  clientAddress,
  getCurrentUser,
  homePathFor,
  otherSidePath,
  readCameBy,
  readDeviceToken,
  readSessionToken,
  readSignInToken,
  setCameBy,
  setDeviceToken,
  setSessionCookie,
  setSharedJob,
  setSignInToken,
  sharedJobId,
  sharedJobPath,
} from '@/lib/auth';
import { endStaffSession, setStaffCookie } from '@/lib/auth/staff-request';
import {
  accountKindSchema,
  requestSignInCode,
  signOut,
  verifySignInCode,
} from '@/lib/auth/service';
import { connectReturnTo, isNextPlans } from '@/lib/auth/return-to';
import type { AccountKind } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { settleCameBy } from '@/modules/growth';
import { getMatchReadiness } from '@/modules/matching';
import { arePlansOn, choosePath } from '@/modules/plans';

export interface SignInState {
  step: 'email' | 'code';
  email: string;
  accountKind: AccountKind;
  error?: string;
  notice?: string;
}

const formSchema = z.object({
  intent: z.enum(['request', 'verify', 'restart']),
  email: z.string().max(320).default(''),
  accountKind: accountKindSchema.default('candidate'),
  code: z.string().max(40).default(''),
});

function publicMessage(error: unknown): string {
  if (!isAppError(error) || error.code === 'internal') {
    getLogger().error('sign_in.failed', { err: error });
  }
  return toPublicError(error).message;
}

/** Their profile or their preferences are still to be filled in. */
const isBeforeFirstMatches = async (userId: number): Promise<boolean> =>
  ['no_profile', 'no_preferences'].includes((await getMatchReadiness(userId)).status);

/** One action drives both steps of the sign-in form. Nothing personal goes in the URL. */
export async function signInAction(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = formSchema.safeParse({
    intent: formData.get('intent') ?? undefined,
    email: formData.get('email') ?? undefined,
    accountKind: formData.get('accountKind') ?? undefined,
    code: formData.get('code') ?? undefined,
  });
  if (!parsed.success) {
    return {
      step: 'email',
      email: '',
      accountKind: 'candidate',
      error: 'Enter a valid email address.',
    };
  }
  const { intent, email, accountKind, code } = parsed.data;

  if (intent === 'restart') return { step: 'email', email, accountKind };

  if (intent === 'request') {
    let isInDoubt: boolean;
    try {
      const { requestToken, isInDoubt: mayBeLost } = await requestSignInCode({
        email,
        accountKind,
        ip: await clientAddress(),
        requestToken: await readSignInToken(),
        deviceToken: await readDeviceToken(),
      });
      await setSignInToken(requestToken);
      isInDoubt = mayBeLost;
    } catch (error) {
      return { step: 'email', email, accountKind, error: publicMessage(error) };
    }
    return {
      step: 'code',
      email: email.trim().toLowerCase(),
      accountKind,
      notice: isInDoubt
        ? 'The code may take a few minutes. If none comes, send a new one.'
        : 'Code sent. It works for 10 minutes.',
    };
  }

  let destination: string;
  try {
    const signedIn = await verifySignInCode({
      email,
      code,
      requestToken: await readSignInToken(),
      currentSessionToken: await readSessionToken(),
    });
    // One browser is one person at a time: either session ends the other.
    if (signedIn.kind === 'staff') {
      await signOut(await readSessionToken(), (await getCurrentUser())?.id);
      await clearSessionCookie();
      await setStaffCookie(signedIn.sessionToken);
      destination = '/staff';
    } else {
      await endStaffSession();
      await setSessionCookie(signedIn.sessionToken);
      const { id, kind } = signedIn.user;
      // Only a candidate has a page for the job. Before their first run is done it is kept too.
      const jobId = kind === 'candidate' ? sharedJobId(formData.get('job')) : null;
      const isNew = jobId !== null && (await isBeforeFirstMatches(id));
      if (jobId !== null && isNew) await setSharedJob(jobId);
      else await clearSharedJob();
      // The pitch, the shared role or the friend that brought them here.
      const onwards = await settleCameBy(signedIn.user, await readCameBy(), signedIn.isNew);
      await clearCameBy();
      destination =
        connectReturnTo(formData.get('returnTo')) ??
        (jobId !== null
          ? sharedJobPath(jobId)
          : isNextPlans(formData.get('next')) && arePlansOn()
            ? choosePath(kind)
            : (onwards ?? (kind === accountKind ? homePathFor(kind) : otherSidePath(kind))));
    }
    await setDeviceToken(signedIn.deviceToken);
    await clearSignInToken();
  } catch (error) {
    return { step: 'code', email, accountKind, error: publicMessage(error) };
  }
  redirect(destination);
}

/** They would rather join without the friend's invite: nothing is noted and nobody is told. */
export async function forgetInviteAction(): Promise<void> {
  await setCameBy('friend', null);
  redirect(SIGN_IN_PATH);
}

export async function signOutAction(): Promise<void> {
  const user = await getCurrentUser();
  await signOut(await readSessionToken(), user?.id);
  await clearSessionCookie();
  await clearSharedJob();
  await clearCameBy();
  redirect(SIGN_IN_PATH);
}
