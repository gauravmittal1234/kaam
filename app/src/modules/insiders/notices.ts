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
export async function tell(
  userId: number,
  message: { subject: string; text: string; sessionId: number },
): Promise<void> {
  try {
    const person = await loadPerson(userId);
    if (!person) return;
    const { appName, appUrl } = getConfig();
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject: message.subject,
      body: `${message.text}\n\nOpen it: ${appUrl}/insiders/sessions/${message.sessionId}\n\nTimes are in India (IST).\n\n${appName}`,
    });
  } catch (error) {
    getLogger().warn('insiders.notice_not_sent', { sessionId: message.sessionId, err: error });
  }
}
