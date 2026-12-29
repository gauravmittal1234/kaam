import type { RecipientType, SizeTier } from './schema';

/**
 * Who a pitch goes to. Pure rules, no database and no AI.
 *
 * The founder's matrix: the first send has one main recipient and one copy; everyone
 * else is a later follow-up the candidate approves, about four days apart. Who fills
 * each place depends on the size of the company. With no size known there is a fixed order, and
 * nothing is asked; the person can always put somebody else first.
 */

/** "Under about 50 people." */
export const SMALL_COMPANY_MAX_PEOPLE = 50;
/** "Over about 500 people." */
export const LARGE_COMPANY_MIN_PEOPLE = 500;
/** Days between the first send and each later recipient. */
export const FOLLOW_UP_GAP_DAYS = 4;
/** A person has one new pitch in this many days, from anybody; see `limits.ts` for shared inboxes. */
export const RECIPIENT_WEEKLY_CAP_DAYS = 7;

export const SIZE_TIER_LABELS: Record<SizeTier, string> = {
  small: `Under about ${SMALL_COMPANY_MAX_PEOPLE} people`,
  mid: `About ${SMALL_COMPANY_MAX_PEOPLE} to ${LARGE_COMPANY_MIN_PEOPLE} people`,
  large: `Over about ${LARGE_COMPANY_MIN_PEOPLE} people`,
};

export const RECIPIENT_LABELS: Record<RecipientType, string> = {
  hiring_manager: 'Hiring manager',
  recruiter: 'Recruiter',
  founder: 'Founder',
  careers_inbox: 'Careers inbox',
};

/** In order: main recipient, copy, then follow-ups. A type not listed is left out. */
export const RECIPIENT_ORDER: Record<SizeTier, RecipientType[]> = {
  small: ['founder', 'careers_inbox', 'hiring_manager'],
  mid: ['hiring_manager', 'recruiter', 'founder', 'careers_inbox'],
  large: ['hiring_manager', 'recruiter', 'careers_inbox'],
};

/** With no job posted, a person who could make one comes before the inbox for applications. */
const DIRECT_ORDER: Record<SizeTier, RecipientType[]> = {
  ...RECIPIENT_ORDER,
  small: ['founder', 'hiring_manager', 'careers_inbox'],
};

const ALL_TYPES: RecipientType[] = ['hiring_manager', 'recruiter', 'founder', 'careers_inbox'];

/**
 * The tier for one of the fixed company-size bands, or null when the band is unknown.
 * "201-1,000" could be either side of 500. It counts as the smaller side: the first email goes
 * to the same two people in both, and nobody the candidate names is left out.
 */
export function tierForSizeBand(band: string | null): SizeTier | null {
  const match = /^([\d,]+)(?:-([\d,]+)|\+)$/.exec(band ?? '');
  if (!match) return null;
  const low = Number((match[1] as string).replace(/,/g, ''));
  const high = match[2] ? Number(match[2].replace(/,/g, '')) : Infinity;
  if (high <= SMALL_COMPANY_MAX_PEOPLE) return 'small';
  if (low > LARGE_COMPANY_MIN_PEOPLE) return 'large';
  return low > SMALL_COMPANY_MAX_PEOPLE ? 'mid' : null;
}

export interface PlanRecipient {
  id: number;
  type: RecipientType;
  email: string | null;
  /** The candidate wants the first email to go to them, whatever the size says. */
  isPutFirst?: boolean;
}

/** Named people before an inbox, and nobody left out: the order while the size is not known. */
const TIER_WHEN_UNKNOWN: SizeTier = 'mid';

/** The size a plan is made with. */
export const planTier = (tier: SizeTier | null): SizeTier => tier ?? TIER_WHEN_UNKNOWN;

export interface RecipientPlan<T extends PlanRecipient> {
  to: T | null;
  cc: T | null;
  followUps: { recipient: T; afterDays: number }[];
  missing: RecipientType[];
  needAddress: T[];
  skipped: RecipientType[];
}

/**
 * Place the known recipients for a company of this size. Only someone with an address
 * can be sent to; when the usual main recipient is unknown, the next in line moves up.
 * Somebody the candidate put first is first.
 */
export function planRecipients<T extends PlanRecipient>(
  tier: SizeTier | null,
  recipients: T[],
  isDirect = false,
): RecipientPlan<T> {
  const order = (isDirect ? DIRECT_ORDER : RECIPIENT_ORDER)[planTier(tier)];
  const byType = new Map(recipients.map((recipient) => [recipient.type, recipient]));
  const sendable: T[] = [];
  const needAddress: T[] = [];
  const missing: RecipientType[] = [];
  for (const type of order) {
    const recipient = byType.get(type);
    if (!recipient) missing.push(type);
    else if (recipient.email) sendable.push(recipient);
    else needAddress.push(recipient);
  }
  // The rest keep their order: a stable sort.
  sendable.sort((a, b) => Number(b.isPutFirst ?? false) - Number(a.isPutFirst ?? false));
  return {
    to: sendable[0] ?? null,
    cc: sendable[1] ?? null,
    followUps: sendable.slice(2).map((recipient, index) => ({
      recipient,
      afterDays: FOLLOW_UP_GAP_DAYS * (index + 1),
    })),
    missing,
    needAddress,
    skipped: ALL_TYPES.filter((type) => !order.includes(type)),
  };
}

/**
 * Who hears again when nobody answers. The other people planned, as they are. When there are
 * none, the one who had the email, once: a person, never an inbox that many people read.
 */
export function followUpsFor<T extends PlanRecipient>(
  plan: Pick<RecipientPlan<T>, 'to' | 'followUps'>,
): RecipientPlan<T>['followUps'] {
  if (plan.followUps.length > 0) return plan.followUps;
  const { to } = plan;
  if (!to?.email || to.type === 'careers_inbox' || isCareersAddress(to.email)) return [];
  return [{ recipient: to, afterDays: FOLLOW_UP_GAP_DAYS }];
}

const EMAIL =
  /[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;

/** Mailbox names that mean "applications go here", not a person. */
const CAREERS_LOCAL =
  /^(?:careers?|jobs?|hiring|recruit(?:ing|ment)?|talent(?:[._-]?acquisition)?|hr|people|join(?:[._-]?us)?|apply|applications?|resumes?|cvs?)(?:[._-](?:india|in|team))?$/;

const LABEL =
  /\b(hiring manager|reports? to|reporting to|recruiter|talent partner|talent acquisition(?: partner| lead)?)\s*[:\-–—]\s*/i;
/** Two or three capitalised words, read case-sensitively, right after the label. */
const NAME = /^([A-Z][a-z'’-]+(?:\s[A-Z][a-z'’-]+){1,2})(?![A-Za-z])/;

/** On this domain or a part of it. */
export function onDomain(email: string, domain: string | null): boolean {
  if (!domain) return false;
  const host = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return host === domain || host.endsWith(`.${domain}`);
}

/** Whether an address is an inbox for applications, not a person. */
export const isCareersAddress = (email: string) =>
  CAREERS_LOCAL.test(email.slice(0, email.lastIndexOf('@')).toLowerCase());

export interface PostingContact {
  type: RecipientType;
  fullName: string | null;
  email: string | null;
}

/**
 * People and inboxes a job post itself names. Deliberately narrow: a person counts only
 * when the post labels them ("Hiring manager: …", "Recruiter: …"), and an address only
 * when it is on the company's own domain. Anything else is left for the candidate to add.
 */
export function findContactsInPosting(
  text: string,
  companyDomain: string | null,
): PostingContact[] {
  const found: PostingContact[] = [];
  const has = (type: RecipientType) => found.some((contact) => contact.type === type);
  for (const line of text.split(/\r?\n/)) {
    const label = LABEL.exec(line);
    if (!label) continue;
    const name = NAME.exec(line.slice(label.index + label[0].length));
    if (!name) continue;
    const type: RecipientType = /manager|report/i.test(label[1] as string)
      ? 'hiring_manager'
      : 'recruiter';
    if (has(type)) continue;
    const email = (line.match(EMAIL) ?? [])
      .map((address) => address.toLowerCase())
      .find((address) => onDomain(address, companyDomain) && !isCareersAddress(address));
    found.push({ type, fullName: name[1] as string, email: email ?? null });
  }
  const inbox = findCareersInbox(text.match(EMAIL) ?? [], companyDomain);
  if (inbox) found.push({ type: 'careers_inbox', fullName: null, email: inbox });
  return found;
}

/** The first careers-like address on the company's own domain, or null. */
export function findCareersInbox(emails: string[], companyDomain: string | null): string | null {
  return (
    emails
      .map((email) => email.trim().toLowerCase())
      .find((email) => onDomain(email, companyDomain) && isCareersAddress(email)) ?? null
  );
}
