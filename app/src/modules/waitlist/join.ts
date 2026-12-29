import { z } from 'zod';
import { hashIp, normalizeEmail } from '@/lib/auth/codes';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueue } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import {
  CONFIRM_TTL_MS,
  currentNotice,
  DAY_MS,
  INVITE_NOTICE,
  LIMITS,
  WAITLIST_MAIL_JOB,
} from './constants';
import { inviteWords } from './invite-mail';
import {
  countRequests,
  findEntryId,
  insertRequest,
  loadForMail,
  saveUnconfirmed,
  setTokens,
  type NewEntry,
} from './queries';
import { hashEmail, hashToken, leaveTokenFor, newConfirmToken } from './tokens';

export interface Caller {
  /** Null when the app cannot know it (TRUSTED_PROXY_HOPS=0): then only the other limits apply. */
  ip: string | null;
  now?: Date;
}

/** The only answer to a request that was understood, whether or not the address is known. */
export interface Asked {
  asked: true;
}

const line = (max: number, tooLong: string) =>
  z
    .string()
    // Control and formatting characters have no place in a name, and could disguise one.
    .transform((text) =>
      text
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .pipe(z.string().max(max, tooLong));
/** An email address as typed, made plain. */
export const address = z
  .string('Enter an email like name@company.com.')
  .transform(normalizeEmail)
  .pipe(z.email('Enter an email like name@company.com.').max(320));

const joinSchema = z.object({
  as: z.enum(['candidate', 'hiring', 'insider'], 'Choose who you are.'),
  name: line(120, 'The name can be up to 120 characters.').pipe(
    z.string().min(2, 'Enter your name.'),
  ),
  email: address,
  role: line(120, 'The role or company can be up to 120 characters.').default(''),
  agree: z.literal('yes', 'Tick the box to agree, and to say that you are 18 or older.'),
  notice: z.string(),
});

function assertOpen(): void {
  if (!getConfig().waitlist.isOpen) {
    throw errors.forbidden('The list is not open yet. Nothing you typed was kept.');
  }
}

/** Hidden from people, so only a program fills it in. */
export const isRobot = (input: object) => 'website' in input && Boolean(input.website);

interface Admitted {
  /** Within what one address may be sent. */
  hasMail: boolean;
  /** Set for a request to leave that came after far too many: keep nothing about a stranger. */
  isFlooded: boolean;
  record: () => Promise<void>;
}

/** Hold the request against the limits for its kind. */
async function admit(
  tx: Sql,
  address: string,
  { ip, now }: Required<Caller>,
  isLeaving: boolean,
): Promise<Admitted> {
  const { authSecret } = getConfig();
  const who = {
    emailHash: hashEmail(authSecret, address),
    ipHash: ip ? hashIp(authSecret, ip) : null,
    isLeaving,
  };
  // One at a time, so that many at once cannot all find room under a limit.
  await lockKey(tx, 'waitlist:requests');
  const counts = await countRequests(tx, who, {
    day: new Date(now.getTime() - DAY_MS),
    hour: new Date(now.getTime() - LIMITS.hourMs),
  });
  const isFull = isLeaving
    ? counts.fromAll >= LIMITS.leavesRecordedPerHour
    : counts.fromAll >= LIMITS.joinsPerHour ||
      (!who.ipHash && counts.fromNetwork >= LIMITS.joinsFromUnknownPerHour);
  if (isFull) getLogger().warn('waitlist.too_many_requests', { isLeaving });
  // Leaving is never refused because of what others do.
  if (isFull && !isLeaving) {
    throw errors.rateLimited('Too many people are joining right now. Try again in an hour.');
  }
  if (who.ipHash && counts.fromNetwork >= LIMITS.perNetworkPerHour) {
    throw errors.rateLimited(
      isLeaving
        ? 'Too many requests to leave from your network. Use the link in any email we sent you, or try again in an hour.'
        : 'Too many requests from your network. Try again in an hour.',
    );
  }
  // Said to nobody: the answer must not tell a stranger that this address was typed before.
  const hasMail =
    counts.mailsToAddress < LIMITS.mailsPerAddressPerDay &&
    (!counts.lastMailAt || now.getTime() - counts.lastMailAt.getTime() >= LIMITS.mailGapMs);
  return { hasMail, isFlooded: isFull, record: () => insertRequest(tx, { ...who, hasMail, now }) };
}

/**
 * Take a request from the form. The entry stays unconfirmed until the person presses the
 * button on the page their email opens. An entry that is already confirmed is not changed:
 * whoever typed the address may not be its owner, who is told by email.
 */
export async function joinWaitlist(input: object, caller: Caller): Promise<Asked> {
  assertOpen();
  if (isRobot(input)) return { asked: true };
  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form and try again.');
  }
  const entry = parsed.data;
  const notice = currentNotice();
  if (entry.notice !== notice.version) {
    throw errors.validation('This page is out of date. Reload it, read the notice and try again.');
  }
  return takeRequest(
    {
      email: entry.email,
      name: entry.name,
      kind: entry.as,
      wanted: entry.role || null,
      noticeVersion: notice.version,
    },
    caller,
  );
}

/** Hold a checked request against the limits, keep it unconfirmed and book the email. */
export async function takeRequest(
  entry: Pick<NewEntry, 'email' | 'name' | 'kind' | 'wanted' | 'noticeVersion'>,
  caller: Caller,
): Promise<Asked> {
  const now = caller.now ?? new Date();
  const id = await inSqlTransaction(async (tx) => {
    const { hasMail, record } = await admit(tx, entry.email, { ip: caller.ip, now }, false);
    await record();
    if (!hasMail) return null;
    await saveUnconfirmed(tx, {
      ...entry,
      noticeLegalName: getConfig().waitlist.legalName,
      now,
      confirmExpiresAt: new Date(now.getTime() + CONFIRM_TTL_MS),
    });
    return findEntryId(tx, entry.email);
  });
  if (id !== null) await enqueue(WAITLIST_MAIL_JOB, { entryId: id, about: 'join' });
  return { asked: true };
}

/**
 * From the site's "Leave the list" page: send the link to the address, if it is here. No
 * number of requests by others stops it. What is sent stays small all the same: only an
 * address on the list gets mail, and at most three a day.
 */
export async function askToLeave(input: object, caller: Caller): Promise<Asked> {
  const now = caller.now ?? new Date();
  if (isRobot(input)) return { asked: true };
  const parsed = z.object({ email: address }).safeParse(input);
  if (!parsed.success) throw errors.validation('Enter an email like name@company.com.');
  const id = await inSqlTransaction(async (tx) => {
    const address = parsed.data.email;
    const { hasMail, isFlooded, record } = await admit(tx, address, { ip: caller.ip, now }, true);
    const entryId = await findEntryId(tx, address);
    if (isFlooded && !(entryId && hasMail)) return null;
    await record();
    // 0 is nobody: the same work is done for an address that is not here.
    return hasMail ? (entryId ?? 0) : null;
  });
  if (id !== null) await enqueue(WAITLIST_MAIL_JOB, { entryId: id, about: 'leave' });
  return { asked: true };
}

const jobSchema = z.object({ entryId: z.number().int(), about: z.enum(['join', 'leave', 'open']) });

/**
 * Run by the worker. The tokens are made here, so they are never in the queue. A second
 * attempt makes a new confirm link; the link for leaving stays the same.
 */
export async function sendWaitlistMail(
  payload: Record<string, unknown>,
  options: { now?: Date } = {},
): Promise<void> {
  const { entryId, about } = jobSchema.parse(payload);
  const now = options.now ?? new Date();
  const { appName, appUrl, authSecret, waitlist } = getConfig();
  const mail = await inSqlTransaction(async (tx) => {
    const entry = await loadForMail(tx, entryId);
    if (!entry) return null;
    const needsConfirming = about === 'join' && !entry.confirmedAt;
    if (needsConfirming && entry.confirmExpiresAt <= now) return null;
    const confirmToken = needsConfirming ? newConfirmToken() : null;
    const leaveToken = leaveTokenFor(authSecret, entry);
    await setTokens(tx, entry.id, {
      confirmHash: confirmToken && hashToken(confirmToken),
      leaveHash: hashToken(leaveToken),
    });
    const isInvite = entry.noticeVersion.startsWith(INVITE_NOTICE);
    return { to: entry.email, isInvite, confirmToken, leaveToken };
  });
  if (!mail) return;
  const leaveLink = `${appUrl}/waitlist/leave/${mail.leaveToken}`;
  const sender = `${appName} is run by ${waitlist.legalName ?? '[company’s legal name: not set]'}.${
    waitlist.contactEmail ? ` Questions about your details: ${waitlist.contactEmail}.` : ''
  }`;
  // Never the name or role that was typed: a stranger may have typed them.
  const [subject, ...body] = mail.isInvite
    ? inviteWords(mail.confirmToken ? 'confirm' : about, {
        appName,
        confirmLink: `${appUrl}/waitlist/confirm/${mail.confirmToken}`,
        leaveLink,
        signInLink: `${appUrl}/sign-in`,
        contact: waitlist.contactEmail,
      })
    : mail.confirmToken
      ? [
          `Confirm your place on the ${appName} list`,
          `Someone, we hope you, asked for early access to ${appName} with this address. To take the place, open this page and press Confirm. The link works for 2 days:`,
          `${appUrl}/waitlist/confirm/${mail.confirmToken}`,
          'If it was not you, do nothing: we delete the request in 2 days. To delete it now:',
          leaveLink,
        ]
      : about === 'join'
        ? [
            `You are already on the ${appName} list`,
            `Someone, perhaps you, asked for early access to ${appName} with this address. It is already on the list, and nothing was changed.`,
            'To leave the list and delete your details, open this page and press the button. You can join again afterwards with other details:',
            leaveLink,
          ]
        : about === 'open'
          ? [
              `${appName} is open for you`,
              `You asked for early access to ${appName}, and your place is ready. Open this page and sign in with this email address. There is no password: we send you a code.`,
              `${appUrl}/sign-in`,
              'We will not remind you. If you no longer want the place, open this page and press the button to delete your details:',
              leaveLink,
            ]
          : [
              `Leave the ${appName} list`,
              `Someone, we hope you, asked to take this address off the ${appName} early-access list. To leave it and delete your details, open this page and press the button:`,
              leaveLink,
              'If it was not you, do nothing.',
            ];
  await getPorts().notify.send({
    channel: 'email',
    to: mail.to,
    subject: subject as string,
    body: (mail.isInvite ? body : [...body, sender]).join('\n\n'),
  });
}
