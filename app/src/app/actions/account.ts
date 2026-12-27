'use server';

import { redirect } from 'next/navigation';
import { clearSessionCookie, requireUser } from '@/lib/auth';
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
