import { followUpsFor, RECIPIENT_LABELS } from './recipients';
import type { PitchStage, PitchStatus, Writer } from './schema';
import type { ClaimView, ContactHelp, ContactOption, PlanView, RecipientView } from './types';

/** Words for the pitch screens. Dates are shown in India time, whatever the server's zone. */

const day = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});
const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

export const formatDay = (date: Date) => day.format(date);
export const formatDayTime = (date: Date) => dayTime.format(date);

export const STATUS_LABEL: Record<PitchStatus, string> = {
  drafting: 'Drafting',
  needs_review: 'Needs your review',
  approved: 'Approved, not sent',
  failed: 'Did not finish',
  applied: 'Applied, no pitch written',
};

/** The reading is done, and the person's own AI is to write. */
export const READY_FOR_OWN_AI = 'Ready for your AI to write';
export const isReadyForOwnAi = (pitch: {
  status: PitchStatus;
  stage: PitchStage;
  writer: Writer;
}): boolean =>
  pitch.status === 'drafting' && pitch.stage === 'waiting' && pitch.writer === 'own_ai';

export const STATUS_TONE: Record<PitchStatus, 'neutral' | 'green' | 'amber' | 'red' | 'indigo'> = {
  drafting: 'indigo',
  needs_review: 'amber',
  approved: 'amber',
  failed: 'red',
  applied: 'neutral',
};

/** The steps of drafting, in order, as the progress display names them. */
export const DRAFTING_STEPS: { stage: PitchStage; label: string }[] = [
  { stage: 'queued', label: 'In the queue' },
  { stage: 'research', label: 'Reading the job post and the company’s own website' },
  { stage: 'writing', label: 'Writing the email, case study and resume' },
  { stage: 'checking', label: 'Checking every claim against its source' },
];

export const NAME_SOURCE_LABEL = {
  job_post: 'named in the job post',
  candidate: 'named by you',
  finder: 'found by an email finder',
} as const;

/** Where a name came from; for a person the finder named, also why they were chosen. */
export function nameSourceText(recipient: RecipientView): string | null {
  if (!recipient.nameSource) return null;
  const label = NAME_SOURCE_LABEL[recipient.nameSource];
  return recipient.foundReason ? `${label}. ${recipient.foundReason}` : label;
}

const CONTACT_HELP_TEXT: Record<ContactHelp['reason'], string> = {
  nobody_found:
    'We found nobody at this company to send this to. Here is what you can do yourself.',
  limit_reached:
    'Rolish has used up its searches for people this month. Here is what you can do yourself.',
  finder_off:
    'There is no person with an address to send this to yet. Here is what you can do yourself.',
};
/** `hasInbox`: the careers inbox is on the list already, so it is not true that there is nobody. */
export const contactHelpText = (help: ContactHelp, hasInbox = false) =>
  hasInbox
    ? 'This goes to the careers inbox. A named person is more likely to answer, so add one if you can.'
    : CONTACT_HELP_TEXT[help.reason];

const CONTACT_OPTION_LABEL: Record<ContactOption['kind'], string> = {
  careers_inbox: 'Write to the inbox the company gives for applications',
  apply_link: 'Apply on the company’s own page',
  type_address: 'Add somebody whose address you know',
  copy_text: 'Copy the email and send it yourself, for example on LinkedIn',
};
export const contactOptionLabel = (option: ContactOption) => CONTACT_OPTION_LABEL[option.kind];

const PROVENANCE_TEXT = {
  web: '; it was seen on a public web page',
  worked_out: '; it was worked out from how the company writes its addresses',
} as const;

export function addressSourceText(recipient: RecipientView): string {
  switch (recipient.emailSource) {
    case 'job_post':
      return 'printed in the job post';
    case 'company_site':
      return 'printed on the company’s own website';
    case 'candidate':
      return 'given by you';
    case 'finder':
      return `${
        recipient.isEmailVerified
          ? 'found by an email finder, which confirmed the mailbox exists'
          : 'found by an email finder, not verified'
      }${recipient.emailProvenance ? PROVENANCE_TEXT[recipient.emailProvenance] : ''}`;
    default:
      return 'none yet';
  }
}

/** How sure we are of an address, in words. Null when there is nothing to be sure of. */
export function confidenceText(recipient: RecipientView): string | null {
  if (!recipient.email) return null;
  if (recipient.emailSource === 'finder') {
    return { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' }[
      recipient.emailConfidence ?? 'low'
    ];
  }
  if (recipient.emailSource === 'candidate') return 'Your own information';
  return 'Published by the company';
}

export const recipientName = (recipient: RecipientView) =>
  recipient.fullName ?? RECIPIENT_LABELS[recipient.type];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PlanStep {
  recipient: RecipientView;
  slot: 'to' | 'cc' | 'follow_up';
  afterDays: number;
  /** The date this would go out if the first email went today. */
  plannedFor: Date;
}

/** The first email and each follow-up, with the date it is planned for, counted from `from`. */
export function planSteps(plan: PlanView, from: Date): PlanStep[] {
  const steps: PlanStep[] = [];
  if (plan.to) steps.push({ recipient: plan.to, slot: 'to', afterDays: 0, plannedFor: from });
  if (plan.cc) steps.push({ recipient: plan.cc, slot: 'cc', afterDays: 0, plannedFor: from });
  for (const item of plan.followUps) {
    steps.push({
      recipient: item.recipient,
      slot: 'follow_up',
      afterDays: item.afterDays,
      plannedFor: new Date(from.getTime() + item.afterDays * DAY_MS),
    });
  }
  return steps;
}

const followUpsOf = (plan: PlanView | null, from: Date): string[] =>
  (plan ? followUpsFor(plan) : []).map(
    ({ recipient, afterDays }) =>
      `${recipientName(recipient)} about ${formatDay(new Date(from.getTime() + afterDays * DAY_MS))}`,
  );

/**
 * What follows if nobody answers, for exactly the people on the pitch: read from the same plan
 * that the send makes its follow-ups from, so it cannot say one thing before and another after.
 */
export function followUpText(plan: PlanView | null, from: Date): string {
  const each = followUpsOf(plan, from);
  if (each.length === 0) return 'No follow-up is planned: a shared inbox is written to once.';
  return `If nobody answers, a follow-up is drafted for ${each.join(', then ')}. ${
    each.length === 1 ? 'It goes' : 'Each goes'
  } only if you approve it.`;
}

/** The same people in the sheet that sends it, beside To and Copy. Null: nobody comes later. */
export function laterText(plan: PlanView | null, from: Date): string | null {
  const each = followUpsOf(plan, from);
  return each.length > 0
    ? `If nobody answers: ${each.join(', then ')}. ${each.length === 1 ? 'It goes' : 'Each goes'} only if you approve it.`
    : null;
}

export const CLAIM_STATUS_LABEL: Record<ClaimView['status'], string> = {
  supported: 'Backed by the source',
  not_supported: 'The source does not back this',
  no_evidence: 'No source found for this',
};

export function claimGroups(claims: ClaimView[]): { title: string; claims: ClaimView[] }[] {
  const you = claims.filter(
    (claim) => claim.status === 'supported' && claim.sourceKind === 'profile',
  );
  const them = claims.filter(
    (claim) => claim.status === 'supported' && claim.sourceKind !== 'profile',
  );
  const flagged = claims.filter((claim) => claim.status !== 'supported');
  return [
    { title: 'Not backed by any source', claims: flagged },
    { title: 'About you · from your confirmed profile', claims: you },
    { title: 'About the company and the role', claims: them },
  ].filter((group) => group.claims.length > 0);
}

/** The same for a company that has posted no job. */
export const DIRECT_READING_LABEL = 'Reading the company’s own website';

/** Quotes that differ only in spacing, case or an end mark are one fact. */
const foldQuote = (quote: string) =>
  ` ${quote
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%₹$]+/gu, ' ')
    .trim()} `;

/**
 * How many different facts the backed claims rest on. The three documents repeat the same
 * few, so the number of claims says more than there is. Two quotes are one fact when one
 * holds the whole of the other and both are from the same source.
 */
export function factCounts(claims: ClaimView[]): { aboutYou: number; aboutCompany: number } {
  const count = (isAboutYou: boolean) => {
    const quotes = claims
      .filter(
        (claim) =>
          claim.status === 'supported' &&
          claim.quote !== null &&
          (claim.sourceKind === 'profile') === isAboutYou,
      )
      .map((claim) => ({
        source: claim.sourceUrl ?? claim.sourceKind,
        text: foldQuote(claim.quote ?? ''),
      }))
      // Longest first, so that a part of a quote always meets the whole.
      .sort((a, b) => b.text.length - a.text.length);
    const facts: typeof quotes = [];
    for (const quote of quotes) {
      if (!facts.some((fact) => fact.source === quote.source && fact.text.includes(quote.text))) {
        facts.push(quote);
      }
    }
    return facts.length;
  };
  return { aboutYou: count(true), aboutCompany: count(false) };
}

/** "9 facts about you, each from your profile. 4 about Zeta, each with a source." */
export function factsText(claims: ClaimView[], companyName: string): string {
  const { aboutYou, aboutCompany } = factCounts(claims);
  const facts = (count: number) => `${count} ${count === 1 ? 'fact' : 'facts'}`;
  const you =
    aboutYou > 0
      ? `${facts(aboutYou)} about you, ${aboutYou === 1 ? '' : 'each '}from your profile.`
      : null;
  const them =
    aboutCompany > 0
      ? `${you ? aboutCompany : facts(aboutCompany)} about ${companyName}, ${aboutCompany === 1 ? '' : 'each '}with a source.`
      : null;
  return [you, them].filter(Boolean).join(' ') || 'No fact was found to back yet.';
}
