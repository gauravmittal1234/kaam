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

const short = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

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
