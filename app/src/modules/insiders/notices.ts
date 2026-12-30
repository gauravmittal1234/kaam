import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { loadPerson } from './queries';

/**
 * Messages to one of the two people, at the address they sign in with. They never name the
 * other person or the company: a mailbox can be read over a shoulder, and an insider's
 * employer must not learn of this. A message that cannot be sent is logged and does not
 * undo what happened.
 */
export const tell = (
  userId: number,
  { sessionId, subject, text }: { subject: string; text: string; sessionId: number },
): Promise<void> =>
  send(userId, { subject, text, path: `/insiders/sessions/${sessionId}` }, { sessionId });

/** To an insider: the check of their work email ends on `day`. It does not name the employer. */
export const tellCheckEnds = (userId: number, day: string): Promise<void> =>
  send(
    userId,
    {
      subject: `Confirm your work email again by ${day}`,
      text: `The check of your work email ends on ${day}. Do it again before then to stay visible. If you changed jobs, use your new work email: what is booked stays.`,
      path: '/insiders/offer',
    },
    { userId },
  );

/** About money to an insider. No amount of detail: never the account, not even its last digits. */
export const tellPayouts = (
  userId: number,
  message: { subject: string; text: string },
): Promise<void> => send(userId, { ...message, path: '/insiders/earnings' }, { userId });

async function send(
  userId: number,
  message: { subject: string; text: string; path: string },
  about: object,
): Promise<void> {
  try {
    const person = await loadPerson(userId);
    if (!person) return;
    const { appName, appUrl } = getConfig();
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject: message.subject,
      body: `${message.text}\n\nOpen it: ${appUrl}${message.path}\n\nTimes are in India (IST).\n\n${appName}`,
    });
  } catch (error) {
    getLogger().warn('insiders.notice_not_sent', { ...about, err: error });
  }
}
