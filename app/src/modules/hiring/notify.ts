import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { loadNoticeAddress } from './application-queries';

/**
 * Tell a candidate that something on one of their applications is waiting for them. The
 * notice names no company, role or person and carries no message text and no hiring
 * note: it only says where to look. A notice that cannot be delivered never undoes the
 * work that caused it.
 */
export async function notifyCandidateOfApplication(
  candidateUserId: number,
  notice: { subject: string; body: string; path: string },
): Promise<void> {
  try {
    const to = await loadNoticeAddress(candidateUserId);
    if (!to) return;
    const config = getConfig();
    await getPorts().notify.send({
      channel: 'email',
      to,
      subject: `${config.appName}: ${notice.subject}`,
      body: `${notice.body}\n\n${config.appUrl}${notice.path}`,
    });
  } catch (error) {
    getLogger().warn('hiring.notify_failed', { err: error });
  }
}
