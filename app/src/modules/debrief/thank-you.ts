import { thankYouBody, thankYouEmail } from '@/modules/notetaker/thank-you';

/**
 * A thank-you mail put together from the candidate's own notes. No AI: every sentence is ours
 * or theirs, so nothing can be in it that was not said.
 */
export function thankYouFrom({
  roleTitle,
  met,
  liked,
  promises,
  from,
}: {
  roleTitle: string;
  met: string;
  liked: string;
  promises: string[];
  from: string | null;
}): string {
  const clean = (text: string) =>
    text
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!]+$/, '');
  const like = clean(liked);
  const mine = promises.map(clean).filter(Boolean);
  const mentions = [
    ...(like ? [`I enjoyed hearing about ${like}.`] : []),
    ...(mine.length === 1 ? [`As promised, here is what I will do next: ${mine[0]}.`] : []),
    ...(mine.length > 1
      ? [`As promised, here is what I will do next:\n${mine.map((each) => `- ${each}`).join('\n')}`]
      : []),
  ];
  // Several people are greeted together, by nobody's name.
  const isOne = met.trim() !== '' && !/[,&/]|\band\b/i.test(met);
  return thankYouEmail(thankYouBody(roleTitle || null, mentions), isOne ? met : null, from);
}
