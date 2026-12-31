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
 * note: it only says where to look. The one exception is the line a team adds when it
 * declines: it is written to be read with the news. A notice that cannot be delivered never undoes the
 * work that caused it.
 */
export async function notifyCandidateOfApplication(
  candidateUserId: number,
  notice: Notice,
): Promise<void> {
  await send(() => loadNoticeAddress(candidateUserId), notice);
}

/** Tell one hiring person something about their own account. */
export async function notifyPerson(userId: number, notice: Notice): Promise<void> {
  await send(() => loadNoticeAddress(userId), notice);
}

/**
 * Tell the hiring team that a candidate answered: the person who arranged it, or a
 * teammate if they have left. The same rule holds: no names and no content. False when
 * the notice reached nobody, so that whoever answered can be told.
 */
export async function notifyHiringTeam(
  team: { companyId: number; userId: number },
  notice: Notice,
): Promise<boolean> {
  const outcome = await send(() => loadTeamAddress(getDb(), team.companyId, team.userId), notice);
  if (outcome === 'no_address') {
    // Every work-email check at the company has lapsed, or everyone has left.
    getLogger().warn('hiring.team_not_reachable', { companyId: team.companyId });
  }
  return outcome === 'sent';
}

async function send(
  address: () => Promise<string | null>,
  notice: Notice,
): Promise<'sent' | 'no_address' | 'failed'> {
  try {
    const to = await address();
    if (!to) return 'no_address';
    const config = getConfig();
    await getPorts().notify.send({
      channel: 'email',
      to,
      subject: `${config.appName}: ${notice.subject}`,
      body: `${notice.body}\n\n${config.appUrl}${notice.path}`,
    });
    return 'sent';
  } catch (error) {
    getLogger().warn('hiring.notify_failed', { err: error });
    return 'failed';
  }
}
