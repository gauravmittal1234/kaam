import { getDb } from '@/lib/db';
import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { loadNoticeAddress } from './application-queries';
import { loadTeamAddress } from './together';

interface Notice {
  subject: string;
  body: string;
  path: string;
}

/**
 * Tell a candidate that something on one of their applications is waiting for them. The
 * notice names no company, role or person and carries no message text and no hiring
 * note: it only says where to look. A notice that cannot be delivered never undoes the
 * work that caused it.
 */
export async function notifyCandidateOfApplication(
  candidateUserId: number,
  notice: Notice,
): Promise<void> {
  await send(() => loadNoticeAddress(candidateUserId), notice);
}

/**
 * Tell the hiring team that a candidate answered: the person who arranged it, or a
 * teammate if they have left. The same rule holds: no names and no content.
 */
export async function notifyHiringTeam(
  team: { companyId: number; userId: number },
  notice: Notice,
): Promise<void> {
  await send(() => loadTeamAddress(getDb(), team.companyId, team.userId), notice);
}

async function send(address: () => Promise<string | null>, notice: Notice): Promise<void> {
  try {
    const to = await address();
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
