import type { KnownFrom } from './constants';

const short = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

/** A note to pass on is read on a phone, by somebody busy. */
const REASONS_SHOWN = 3;

/** A line of the posting, and what the candidate has for it: quoted, never rewritten. */
export interface ForwardReason {
  skill: string;
  need: string;
  yours: { text: string; where: string } | null;
}

export interface ForwardContext {
  candidateName: string;
  role: { title: string; companyName: string };
  /** The posting. Null for a job that takes applications on Rolish only. */
  link: string | null;
  reasons: ForwardReason[];
  /** Their newest job, said when no line of the posting can be answered. */
  latest: { title: string; company: string } | null;
}

/**
 * What somebody at the company can pass on as it is: who, for which job, why, and where the
 * job is. Every reason is a line of the posting beside a line of the confirmed profile. No
 * pay, no contact details, no AI.
 */
export function forwardBlock({
  candidateName,
  role,
  link,
  reasons,
  latest,
}: ForwardContext): string {
  const quoted = (text: string) => `“${short(text, 180).replace(/^[•\-*]\s*/, '')}”`;
  // What they did first: a named skill alone says less.
  const best = [...reasons.filter((one) => one.yours), ...reasons.filter((one) => !one.yours)];
  const lines = best
    .slice(0, REASONS_SHOWN)
    .map(({ skill, need, yours }) =>
      yours
        ? `• The job asks: ${quoted(need)}\n  I did: ${quoted(yours.text)} (${short(yours.where, 120)})`
        : `• The job asks: ${quoted(need)}\n  I have: ${short(skill, 60)}, in my skills`,
    );
  const why =
    lines.length > 0
      ? `Why I could fit:\n${lines.join('\n')}`
      : latest
        ? `My latest job: ${short(latest.title, 80)}, ${short(latest.company, 60)}`
        : null;
  return [
    `${short(candidateName, 80)}, for ${short(role.title, 80)} at ${short(role.companyName, 60)}`,
    why,
    link ? `The job: ${link}` : 'The job is posted on Rolish.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** "You worked together at Lantern Labs" */
export function knownText(from: KnownFrom, at: string | null): string {
  if (from === 'work') return at ? `You worked together at ${at}` : 'You worked together';
  if (from === 'college') return at ? `You studied together at ${at}` : 'You studied together';
  return from === 'friend' ? 'A friend or family' : 'Added by you';
}

/** The block, with a line to the person who is asked to pass it on. */
export function forwardMessage(firstName: string, block: string): string {
  return `Hi ${short(firstName, 40) || 'there'}, would you pass this on to whoever is hiring for it? No pressure at all if not.\n\n${block}`;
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
