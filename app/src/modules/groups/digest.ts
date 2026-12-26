import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { DIGEST_GAP_HOURS } from './constants';
import { claimDigest, loadDigestDue } from './queries';

/**
 * The only notice groups send: "there is new activity in your groups". It quotes nothing
 * and names no person and no group; it only says where to look. At most one a day per
 * person, and a member can turn it off. Never sent to a hiring account.
 */
export async function sendGroupDigests(options: { now?: Date } = {}): Promise<{ sent: number }> {
  const now = options.now ?? new Date();
  const notAfter = new Date(now.getTime() - DIGEST_GAP_HOURS * 3_600_000);
  const config = getConfig();
  let sent = 0;
  for (const person of await loadDigestDue(notAfter, 500)) {
    // Claimed before sending: a crash or a second worker can skip a day, never send twice.
    if (!(await claimDigest(person.userId, notAfter, now))) continue;
    try {
      await getPorts().notify.send({
        channel: 'email',
        to: person.email,
        subject: `${config.appName}: new activity in your groups`,
        body: [
          'There are new posts or comments in your groups.',
          `${config.appUrl}/groups`,
          'To stop these emails, open Groups and turn off the activity email.',
        ].join('\n\n'),
      });
      sent += 1;
    } catch (error) {
      getLogger().warn('groups.digest_failed', { err: error });
    }
  }
  if (sent > 0) getLogger().info('groups.digest_sent', { sent });
  return { sent };
}
