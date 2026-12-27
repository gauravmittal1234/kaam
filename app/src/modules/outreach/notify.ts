import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { loadUserEmail } from './queries';

export interface CandidateNotice {
  subject: string;
  body: string;
  path: string;
}

/** The same, for a job that tries again when it cannot be delivered. */
export async function sendNotice(userId: number, notice: CandidateNotice): Promise<void> {
  const to = await loadUserEmail(userId);
  if (!to) return;
  const config = getConfig();
  await getPorts().notify.send({
    channel: 'email',
    to,
    subject: `${config.appName}: ${notice.subject}`,
    body: `${notice.body}\n\n${config.appUrl}${notice.path}`,
  });
}

/**
 * Tell a candidate something is waiting for them. The notice names no recipient and
 * carries none of a reply's text: it only says where to look. A notice that cannot be
 * delivered never undoes the work that caused it.
 */
export async function notifyCandidate(userId: number, notice: CandidateNotice): Promise<void> {
  try {
    await sendNotice(userId, notice);
  } catch (error) {
    getLogger().warn('outreach.notify_failed', { err: error });
  }
}
