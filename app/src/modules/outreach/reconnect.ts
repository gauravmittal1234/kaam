import { claimEndedNotice, releaseEndedNotice } from '@/modules/mailbox';
import { sendNotice } from './notify';
import { RECONNECT_PATH } from './types';

/**
 * Tell a candidate, once for each time it happens, that Google ended the connection to
 * their Gmail. Safe to run again: whoever claims the notice first sends it.
 */
export async function runReconnectNotice(
  mailboxId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const userId = await claimEndedNotice(mailboxId, now);
  if (userId === null) return;
  try {
    await sendNotice(userId, {
      subject: 'reconnect your Gmail',
      body: [
        'Google has ended the connection to your Gmail.',
        'Until you reconnect it, nothing you approve can be sent and replies to your pitches do not show up here. Check your own inbox for replies until then.',
        'To reconnect it, open this page:',
      ].join('\n\n'),
      path: RECONNECT_PATH,
    });
  } catch (error) {
    await releaseEndedNotice(mailboxId, now);
    throw error;
  }
}
