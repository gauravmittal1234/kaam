import type { KnownFrom } from './constants';

const short = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

/** A line of the posting, and what the candidate has for it. */
export interface ForwardReason {
  skill: string;
  need: string;
  yours: { text: string; title: string; company: string } | null;
}

export interface ForwardContext {
  role: { title: string; companyName: string };
  /** The posting. Null for a job that takes applications on Rolish only. */
  link: string | null;
  /** The strongest first. */
  reasons: ForwardReason[];
  /** Their newest job, with what they did there: said when no line of the posting is answered. */
  latest: { title: string; company: string; highlights: string[] } | null;
}

/** A longer line of a resume does not read as something one says to a friend. */
const LONGEST_PROOF = 150;
/** Verbs a resume line starts with that do not end in "ed". */
const PAST = new Set(
  'ran led built grew cut won wrote made set took drove brought sold taught held began kept oversaw rebuilt'.split(
    ' ',
  ),
);

/**
 * "Ran the pricing test." said by the person who did it: "I ran the pricing test". The words
 * stay theirs. Null when the line does not start with what they did, or is too long to say.
 */
function said(line: string): string | null {
  const text = line
    .replace(/\s+/g, ' ')
    .replace(/^[\s•\-*]+/, '')
    .replace(/[\s.;,]+$/, '');
  const first = /^[A-Za-z]+(?= )/.exec(text)?.[0].toLowerCase();
  if (!first || text.length > LONGEST_PROOF || /[.!?] /.test(text)) return null;
  if (!PAST.has(first) && !/[^e]ed$/.test(first)) return null;
  return `I ${first}${text.slice(first.length)}`;
}

/** One thing they have done, from the confirmed profile only: nothing is added to it. */
function proof({ reasons, latest }: ForwardContext): string | null {
  const lines = [
    ...reasons.flatMap(({ yours }) => (yours ? [yours] : [])),
    ...(latest?.highlights ?? []).map((text) => ({ text, company: latest?.company ?? '' })),
  ];
  for (const { text, company } of lines) {
    const done = said(text);
    if (done) return `At ${short(company, 60)} ${done}.`;
  }
  return latest
    ? `My latest job is ${short(latest.title, 80)} at ${short(latest.company, 60)}.`
    : null;
}

/**
 * What a friend at the company gets, as one would write it in WhatsApp: which job, one thing
 * they have done, what is asked, and the posting. No pay, no contact details, no AI.
 */
export function forwardBlock(context: ForwardContext): string {
  const { role, link } = context;
  const job = `the ${short(role.title, 80)} role at ${short(role.companyName, 60)}`;
  return [
    `I’d like to apply for ${job}${link ? '' : ', which is posted on Rolish'}.`,
    proof(context),
    `Could you pass this on to whoever is hiring for it?${link ? ` ${link}` : ''}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** "You worked together at Lantern Labs" */
export function knownText(from: KnownFrom, at: string | null): string {
  if (from === 'work') return at ? `You worked together at ${at}` : 'You worked together';
  if (from === 'college') return at ? `You studied together at ${at}` : 'You studied together';
  return from === 'friend' ? 'A friend or family' : 'Added by you';
}

/** The same, to the person who is asked. */
export function forwardMessage(firstName: string, block: string): string {
  return `Hi ${short(firstName, 40) || 'there'}, ${block}`;
}

/**
 * The note a candidate copies and sends on LinkedIn themselves. Written by the program
 * from fixed sentences: no AI, and nothing about the connection beyond their first name.
 * The candidate can change every word before copying. Rolish sends nothing.
 */
export interface MessageContext {
  firstName: string;
  /** A role the candidate is looking at, when the note is about one. */
  role?: { title: string; companyName: string } | null;
  /** 'referral' asks whether they would refer the candidate; 'advice' asks for a short chat. */
  kind: 'advice' | 'referral';
}

export function connectionMessage(context: MessageContext): string {
  const name = short(context.firstName, 40) || 'there';
  const role = context.role
    ? `the ${short(context.role.title, 80)} role at ${short(context.role.companyName, 60)}`
    : null;
  if (context.kind === 'referral') {
    return role
      ? `Hi ${name}, hope you are well. I am applying for ${role}. If you think I could be a fit, would you be open to referring me? I can send my resume and a short note on why I am interested. No pressure at all if not.`
      : `Hi ${name}, hope you are well. I am looking for my next role. If something opens up on your team that you think I could fit, would you be open to referring me? Happy to send my resume. No pressure at all if not.`;
  }
  return role
    ? `Hi ${name}, hope you are well. I am looking at ${role}. Could I ask you two or three questions about the team and how it works? Ten minutes is plenty.`
    : `Hi ${name}, hope you are well. I am looking for my next role and would value your view. Could I ask you two or three questions? Ten minutes is plenty.`;
}
