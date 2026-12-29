/** Words of a shared role. Safe in client components. */

export const ANSWER_LINE = 'Answer with an idea, not just a resume';

/** The words we suggest. The team member changes them, and posts them themself. */
export function shareWords(
  role: { title: string; place: string; isOnRolish: boolean },
  companyName: string,
  link: string,
): string {
  const where = role.place ? ` (${role.place})` : '';
  return [
    `We are hiring: ${role.title} at ${companyName}${where}.`,
    role.isOnRolish
      ? `${ANSWER_LINE}: what would you do first in this job, and why?`
      : 'You can read the whole job without an account.',
    `Read the job and apply: ${link}`,
  ].join('\n\n');
}

/** LinkedIn takes a link and no words, so the words are copied first and pasted there. */
export const linkedInShare = (link: string) =>
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`;
export const whatsAppShare = (words: string) => `https://wa.me/?text=${encodeURIComponent(words)}`;
