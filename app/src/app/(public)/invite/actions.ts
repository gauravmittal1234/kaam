'use server';

import { clientAddress } from '@/lib/auth';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { askForInvite, askToLeave } from '@/modules/waitlist';

/** The two forms of /invite. No session is read, and the answer never says who is on the list. */
export interface AskState {
  sentTo: string | null;
  error: string | null;
  /** What was typed, so that the form keeps it. It goes back to the same browser only. */
  typed: { email: string; as: string };
}

async function run(
  form: FormData,
  work: (input: Record<string, unknown>, ip: string | null) => Promise<unknown>,
): Promise<AskState> {
  const input = Object.fromEntries(
    ['email', 'as', 'agree', 'notice', 'website'].map((name) => {
      const value = form.get(name);
      return [name, typeof value === 'string' ? value.slice(0, 400) : undefined];
    }),
  );
  const typed = { email: input.email ?? '', as: input.as ?? '' };
  try {
    await work(input, await clientAddress());
    return { sentTo: typed.email.trim(), error: null, typed };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal')
      getLogger().error('invite.failed', { err: error });
    return { sentTo: null, error: toPublicError(error).message, typed };
  }
}

export async function askForInviteAction(_previous: AskState, form: FormData): Promise<AskState> {
  return run(form, (input, ip) => askForInvite(input, { ip }));
}

export async function removeAddressAction(_previous: AskState, form: FormData): Promise<AskState> {
  return run(form, (input, ip) => askToLeave(input, { ip }));
}
