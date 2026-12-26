/**
 * The thank-you note. The frame is ours; the AI adds only sentences that rest on something
 * the other side said. It is text on a screen until the candidate puts it in a reply draft,
 * and even then it waits for their approval like every other message.
 */
export function thankYouBody(roleTitle: string | null, mentions: string[]): string {
  const about = roleTitle ? ` about the ${roleTitle.replace(/\s+role$/i, '')} role` : '';
  return [
    `Thank you for taking the time to speak with me${about}.`,
    ...(mentions.length > 0 ? [mentions.join(' ')] : []),
    'Please let me know if there is anything more you need from me.',
  ].join('\n\n');
}

/** The note as a whole email: a greeting by the name on their own reply, and a sign-off. */
export function thankYouEmail(body: string, to: string | null, from: string | null): string {
  const first = to?.replace(/\s+/g, ' ').trim().split(' ')[0];
  return [`Hi${first ? ` ${first}` : ''},`, body, ...(from ? [from] : [])].join('\n\n');
}
