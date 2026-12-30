import { createHash } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { errors, isAppError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getMailbox } from '@/modules/mailbox';
import { MailNotConnectedError, type SiteMail } from '@/ports/mail';
import { getPorts } from '@/ports/registry';
import { keepMailJobs, takeReceipt } from './finds';
import { readSiteMail } from './mail/read';
import { htmlToMailText } from './mail/text';
import {
  clearMailSeen,
  forgetMailSeen,
  loadApplySettings,
  noteMailSeen,
  setMailOn,
  takeDueInboxes,
} from './queries';
import { SITES, type JobSiteKind } from './sites';

/**
 * The emails of job sites, read from the person's own Gmail. OFF: our Gmail notice promises that
 * Rolish opens only the threads it started, so ALERT_MAIL_ENABLED stays 0 until that notice says
 * otherwise and Google has approved it. Even then nobody's inbox is read before they allow it here.
 * Only emails from the domains in sites.ts are opened. Of an email nothing is kept but its jobs.
 */

const DAY_MS = 24 * 3_600_000;
export const READ_EVERY_MS = 6 * 3_600_000;
const FIRST_LOOK_MS = 3 * DAY_MS;
/** Emails can arrive late. What was seen before is known by its mark. */
const OVERLAP_MS = DAY_MS;
const SEEN_KEPT_MS = 30 * DAY_MS;
const MOST_MAILS = 30;
const MOST_PEOPLE = 20;

const DOMAINS = SITES.flatMap(({ domains }) => domains);
const senderOf = (domain: string): JobSiteKind | undefined =>
  SITES.find(({ domains }) => domains.some((one) => domain === one || domain.endsWith(`.${one}`)));

export interface AlertMailView {
  isOn: boolean;
  isConnected: boolean;
}
/** Null while the feature is off for everybody: then no screen speaks of it. */
export async function getAlertMail(userId: number): Promise<AlertMailView | null> {
  if (!getConfig().isAlertMailEnabled) return null;
  const [{ mailOnAt }, mailbox] = await Promise.all([
    loadApplySettings(userId),
    getMailbox(userId),
  ]);
  return { isOn: mailOnAt !== null, isConnected: mailbox?.status === 'connected' };
}

export async function setAlertMail(
  userId: number,
  isOn: boolean,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  // Turning it off always works.
  if (isOn) {
    const view = await getAlertMail(userId);
    if (!view) throw errors.notFound('That is not open yet.');
    if (!view.isConnected) throw errors.conflict('Connect your Gmail first.');
  }
  await setMailOn(userId, isOn ? now : null);
}

const keyOf = (userId: number, mail: SiteMail) =>
  createHash('sha256').update(`${userId}\n${mail.messageId}`).digest('hex');

/** The words first; many of these emails have their links in the HTML only. */
function readMail(mail: SiteMail, site: string) {
  const plain = readSiteMail(mail.bodyText, site);
  if (plain.kind === 'received' || (plain.kind === 'jobs' && plain.jobs.some(({ url }) => url))) {
    return plain;
  }
  const drawn = readSiteMail(htmlToMailText(mail.bodyHtml), site);
  return drawn.kind === 'nothing' ? plain : drawn;
}

async function readInbox(userId: number, since: Date, now: Date): Promise<void> {
  const { mail } = getPorts();
  if (!mail.listSiteMail) return;
  const mails = await mail.listSiteMail({
    accountId: userId,
    domains: DOMAINS,
    since,
    limit: MOST_MAILS,
  });
  for (const one of mails) {
    const site = senderOf(one.senderDomain);
    if (!site) continue;
    // They may have turned it off while this ran.
    if (!(await loadApplySettings(userId)).mailOnAt) return;
    const key = keyOf(userId, one);
    if (!(await noteMailSeen(userId, key))) continue;
    try {
      const read = readMail(one, site.key);
      if (read.kind === 'jobs') {
        await keepMailJobs(userId, { site: site.key, jobs: read.jobs }, { now });
      } else if (read.kind === 'received') {
        await takeReceipt(userId, { site: site.key, job: { ...read.job, place: '' } }, { now });
      }
    } catch (error) {
      if (!isAppError(error)) {
        await forgetMailSeen(userId, key);
        throw error;
      }
      // Enough for today: this one and the rest wait. Anything else would fail the same way again.
      if (error.code === 'rate_limited') return forgetMailSeen(userId, key);
    }
  }
}

/** One round: the people whose turn it is, one after the other. */
export async function readDueInboxes({ now = new Date() }: { now?: Date } = {}): Promise<number> {
  if (!getConfig().isAlertMailEnabled) return 0;
  await clearMailSeen(new Date(now.getTime() - SEEN_KEPT_MS));
  const due = await takeDueInboxes(now, new Date(now.getTime() - READ_EVERY_MS), MOST_PEOPLE);
  for (const { userId, readAt, onAt } of due) {
    const since = readAt
      ? new Date(readAt.getTime() - OVERLAP_MS)
      : new Date(onAt.getTime() - FIRST_LOOK_MS);
    try {
      await readInbox(userId, since, now);
    } catch (error) {
      if (error instanceof MailNotConnectedError) continue;
      // The kind of error only: its words could hold something of the email.
      getLogger().warn('apply.site_mail_failed', {
        userId,
        kind: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
  return due.length;
}
