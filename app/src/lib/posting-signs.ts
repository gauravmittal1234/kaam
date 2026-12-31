import { asksForMoney } from './money-asked';

/**
 * Signs in a posting's own words that nobody should be shown it: it asks the candidate for
 * money, or for ID or bank details. Rules alone, no AI. The "Is this job real?" check, a job
 * someone pasted and the reading of job boards all go by these.
 */
export type PostingSign = 'money' | 'identity';

/** Lines and sentences, for quoting one of them back. */
export const linesOf = (text: string): string[] =>
  text
    .split(/\n+|(?<=[.!?।])(?<!\brs\.)\s+/i)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const PAPERS =
  /aadhaa?r|आधार|\bpan card\b|पैन कार्ड|\bbank (account|details|passbook)\b|\bpassbook\b|\botp\b|\bupi pin\b|\bcvv\b/iu;
const HAND_OVER =
  /\b(send|share|submit|upload|provide|whats\s?app)\b[^.]{0,40}\b(your|copy|photo|scan|picture)\b|भेजें/iu;

const SIGNS: [PostingSign, (line: string) => boolean][] = [
  ['money', asksForMoney],
  ['identity', (line) => PAPERS.test(line) && HAND_OVER.test(line)],
];

/** The first line that shows each sign, as it is written. */
export function signsIn(text: string): { kind: PostingSign; line: string }[] {
  const lines = linesOf(text);
  return SIGNS.flatMap(([kind, isSeen]) => {
    const line = lines.find(isSeen);
    return line ? [{ kind, line }] : [];
  });
}

const QUOTE_CHARS = 160;
/** A line, short enough to show beside a warning. */
export const quoted = (line: string): string =>
  line.length > QUOTE_CHARS ? `${line.slice(0, QUOTE_CHARS)}…` : line;
