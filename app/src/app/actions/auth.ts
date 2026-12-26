'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  SIGN_IN_PATH,
  clearSessionCookie,
  clearSignInToken,
  clientAddress,
  getCurrentUser,
  homePathFor,
  readDeviceToken,
  readSessionToken,
  readSignInToken,
  setDeviceToken,
  setSessionCookie,
  setSignInToken,
} from '@/lib/auth';
import { endStaffSession, setStaffCookie } from '@/lib/auth/staff-request';
import {
  accountKindSchema,
  requestSignInCode,
  signOut,
  verifySignInCode,
} from '@/lib/auth/service';
import { connectReturnTo } from '@/lib/auth/return-to';
import type { AccountKind } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';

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
    try {
      const { requestToken } = await requestSignInCode({
        email,
        accountKind,
        ip: await clientAddress(),
        requestToken: await readSignInToken(),
        deviceToken: await readDeviceToken(),
      });
      await setSignInToken(requestToken);
    } catch (error) {
      return { step: 'email', email, accountKind, error: publicMessage(error) };
    }
    return {
      step: 'code',
      email: email.trim().toLowerCase(),
      accountKind,
      notice: 'Code sent. It works for 10 minutes.',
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
      destination = connectReturnTo(formData.get('returnTo')) ?? homePathFor(signedIn.user.kind);
    }
    await setDeviceToken(signedIn.deviceToken);
    await clearSignInToken();
  } catch (error) {
    return { step: 'code', email, accountKind, error: publicMessage(error) };
  }
  redirect(destination);
}

export async function signOutAction(): Promise<void> {
  const user = await getCurrentUser();
  await signOut(await readSessionToken(), user?.id);
  await clearSessionCookie();
  redirect(SIGN_IN_PATH);
}
