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

const FEE =
  /\b(registration|processing|training|security|joining|application|documentation|verification|laptop|kit|uniform|gate ?pass|interview|onboarding|caution|refundable)\s+(security\s+)?(fees?|charges?|deposit|amount|money|payment)\b|(पंजीकरण|रजिस्ट्रेशन|प्रोसेसिंग|ट्रेनिंग|सिक्योरिटी)\s*(शुल्क|फीस|फ़ीस|राशि|चार्ज|डिपॉजिट)/iu;
/** What makes a fee one the candidate pays: a sum, a condition, or words that tell them to. */
const ASKED =
  /(₹|\brs\.?|\binr)\s*\d|\d\s*\/-|\brefundable\b|\b(candidates?|you|applicants?)\s+(must|have to|has to|need to|should)\s+(first\s+)?(pay|deposit|submit|transfer)\b|\bto (join|apply|confirm|register)\b|\bbefore (joining|the interview|interview)\b|\b(jama|dena|deni|bharna|bharni|lagega|lagegi|karna)\b|जमा|देना|देनी|भुगतान/iu;
const DENIED_BEFORE =
  /\b(no|zero|without|never|not|don['’]t|koi)\s+((ask(ing)?|charge|take|collect|any|for|a|an)\s+){0,3}$/i;
const DENIED_AFTER = /^\W*(\w+\s+){0,3}(not|nahi|nahin)\b|^[^।.]{0,30}नहीं/iu;

function asksForMoney(line: string): boolean {
  const match = FEE.exec(line);
  if (!match || !ASKED.test(line)) return false;
  const after = line.slice(match.index + match[0].length);
  return !DENIED_BEFORE.test(line.slice(0, match.index)) && !DENIED_AFTER.test(after);
}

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
