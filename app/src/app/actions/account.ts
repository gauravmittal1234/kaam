'use server';

import { redirect } from 'next/navigation';
import {
  clearSessionCookie,
  clientAddress,
  readSessionToken,
  requireRole,
  requireUser,
  setDeviceToken,
  setSessionCookie,
} from '@/lib/auth';
import { changeEmail, requestEmailChange } from '@/lib/auth/change-email';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';

export interface DeleteAccountState {
  step: 'start' | 'code';
  error?: string;
  notice?: string;
}

/** Deletes the caller's own account only: who that is comes from the session, never the form. */
export async function deleteAccountAction(
  previous: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const intent = formData.get('intent');
  if (intent === 'cancel') return { step: 'start' };
  try {
    const user = await requireUser();
    if (intent !== 'delete') {
      await requestDeletionCode(user);
      return { step: 'code', notice: 'Code sent. It works for 10 minutes.' };
    }
    await deleteAccount(user, formData.get('code'));
    await clearSessionCookie();
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') {
      getLogger().error('account.delete_failed', { err: error });
    }
    const step = previous.step === 'code' ? 'code' : 'start';
    return { step, error: toPublicError(error).message };
  }
  redirect('/account-deleted');
}

export interface ChangeEmailState {
  step: 'email' | 'code' | 'done';
  email: string;
  error?: string;
  notice?: string;
}

/** Another address to sign in with. Whose account it is comes from the session, never the form. */
export async function changeEmailAction(
  previous: ChangeEmailState,
  formData: FormData,
): Promise<ChangeEmailState> {
  const intent = formData.get('intent');
  const email = String(formData.get('email') ?? '').slice(0, 320);
  if (intent === 'restart') return { step: 'email', email };
  try {
    const user = await requireRole('candidate');
    const sessionToken = await readSessionToken();
    if (intent !== 'change') {
      const { isInDoubt } = await requestEmailChange(user, {
        newEmail: email,
        sessionToken,
        ip: await clientAddress(),
      });
      return {
        step: 'code',
        email: email.trim().toLowerCase(),
        notice: isInDoubt
          ? 'The code may take a few minutes. If none comes, send a new one.'
          : 'Code sent. It works for 10 minutes.',
      };
    }
    const changed = await changeEmail(user, {
      newEmail: email,
      code: String(formData.get('code') ?? '').slice(0, 40),
      sessionToken,
    });
    await setSessionCookie(changed.sessionToken);
    await setDeviceToken(changed.deviceToken);
    return { step: 'done', email: changed.email };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') {
      getLogger().error('account.email_change_failed', { err: error });
    }
    const step = previous.step === 'code' ? 'code' : 'email';
    return { step, email, error: toPublicError(error).message };
  }
}
