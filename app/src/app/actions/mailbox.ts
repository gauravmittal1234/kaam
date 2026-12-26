'use server';

import { revalidatePath } from 'next/cache';
import { readSessionToken, setGmailConnectToken } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { safeReturnPath, startConnect, type DisconnectResult } from '@/modules/mailbox';
import { disconnectOwnMailbox } from '@/modules/outreach';
import { asCandidate, type ActionResult } from './as-candidate';

/** Server actions for the caller's own mailbox. There is one, so no id is ever taken. */

/**
 * Begin connecting. Returns Google's address for the browser to open: the page's security
 * policy does not let a form be sent to another site, so this cannot be a redirect.
 */
export async function startConnectAction(
  returnTo: unknown,
): Promise<ActionResult<{ url: string }>> {
  return asCandidate('mailbox.start_failed', async (user) => {
    const path = safeReturnPath(returnTo);
    if (!path) throw errors.validation('That page cannot be returned to.');
    const sessionToken = await readSessionToken();
    if (!sessionToken) throw errors.unauthenticated();
    const { url, browserToken } = await startConnect({
      userId: user.id,
      sessionToken,
      returnTo: path,
    });
    await setGmailConnectToken(browserToken);
    return { url };
  });
}

/** Disconnect the caller's mailbox and delete what was read from it. */
export async function disconnectMailboxAction(): Promise<
  ActionResult<{ result: DisconnectResult }>
> {
  return asCandidate('mailbox.disconnect_failed', async (user) => {
    const result = await disconnectOwnMailbox(user.id);
    for (const path of ['/preferences', '/tracker', '/messages', '/home']) revalidatePath(path);
    return { result };
  });
}
