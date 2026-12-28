import { isPersonalOrDisposable } from '@/modules/hiring';
import type { Caution, CautionKind } from './caution-text';
import { linesOf } from './text';

/**
 * Signs that a posting is a scam, found by rules and quoted back. A caution never blocks
 * anything: it names what was seen, and the candidate decides.
 */
const QUOTE_CHARS = 160;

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

const CHAT_LINK = /\b(wa\.me|chat\.whatsapp\.com|api\.whatsapp\.com|t\.me|telegram\.me)\//i;
const CHAT_NAME = /whats\s?app|telegram|व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप|वाट्सएप|टेलीग्राम/iu;
/** The row of x is a phone number that /check hid before the text was sent. */
const CHAT_CALL =
  /\+?\d[\d\s-]{8,}\d|\bx{5}\b|\b(apply|resume|cv|interview|interested|hr|dm|ping|reach (us|out)|message (us|me)|contact (us|me)|group|bhej\w*)\b|भेजें|संपर्क/iu;
const invitesToChat = (line: string) =>
  CHAT_LINK.test(line) || (CHAT_NAME.test(line) && CHAT_CALL.test(line));

const PAPERS =
  /aadhaa?r|आधार|\bpan card\b|पैन कार्ड|\bbank (account|details|passbook)\b|\bpassbook\b|\botp\b|\bupi pin\b|\bcvv\b/iu;
const HAND_OVER =
  /\b(send|share|submit|upload|provide|whats\s?app)\b[^.]{0,40}\b(your|copy|photo|scan|picture)\b|भेजें/iu;

const MAIL = /[a-z0-9._%+-]+@((?:[a-z0-9-]+\.)+[a-z]{2,24})/gi;
const givesPersonalMail = (line: string) =>
  [...line.matchAll(MAIL)].some(([, domain]) => domain && isPersonalOrDisposable(domain));

const RULES: [CautionKind, (line: string) => boolean][] = [
  ['money', asksForMoney],
  ['identity', (line) => PAPERS.test(line) && HAND_OVER.test(line)],
  ['chat', invitesToChat],
  ['personal_mail', givesPersonalMail],
];

export function cautionsIn(text: string): Caution[] {
  const lines = linesOf(text);
  return RULES.flatMap(([kind, isSeen]) => {
    const line = lines.find(isSeen);
    if (!line) return [];
    return [{ kind, quote: line.length > QUOTE_CHARS ? `${line.slice(0, QUOTE_CHARS)}…` : line }];
  });
}
