import { linesOf, quoted, signsIn } from '@/lib/posting-signs';
import { isPersonalOrDisposable } from '@/modules/hiring';
import type { Caution, CautionKind } from './caution-text';

/**
 * Signs that a posting is a scam, found by rules and quoted back. A caution never blocks
 * anything: it names what was seen, and the candidate decides.
 */
const CHAT_LINK = /\b(wa\.me|chat\.whatsapp\.com|api\.whatsapp\.com|t\.me|telegram\.me)\//i;
const CHAT_NAME = /whats\s?app|telegram|व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप|वाट्सएप|टेलीग्राम/iu;
/** The row of x is a phone number that /check hid before the text was sent. */
const CHAT_CALL =
  /\+?\d[\d\s-]{8,}\d|\bx{5}\b|\b(apply|resume|cv|interview|interested|hr|dm|ping|reach (us|out)|message (us|me)|contact (us|me)|group|bhej\w*)\b|भेजें|संपर्क/iu;
const invitesToChat = (line: string) =>
  CHAT_LINK.test(line) || (CHAT_NAME.test(line) && CHAT_CALL.test(line));

const MAIL = /[a-z0-9._%+-]+@((?:[a-z0-9-]+\.)+[a-z]{2,24})/gi;
const givesPersonalMail = (line: string) =>
  [...line.matchAll(MAIL)].some(([, domain]) => domain && isPersonalOrDisposable(domain));

const RULES: [CautionKind, (line: string) => boolean][] = [
  ['chat', invitesToChat],
  ['personal_mail', givesPersonalMail],
];

export function cautionsIn(text: string): Caution[] {
  const lines = linesOf(text);
  return [
    ...signsIn(text).map(({ kind, line }) => ({ kind, quote: quoted(line) })),
    ...RULES.flatMap(([kind, isSeen]) => {
      const line = lines.find(isSeen);
      return line ? [{ kind, quote: quoted(line) }] : [];
    }),
  ];
}
