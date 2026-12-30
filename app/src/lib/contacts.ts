/** Contact details taken out of a text before it is given to somebody else's AI. */

/** An address, also with "[at]" and "[dot]" written out. Each run of characters is tried once. */
const EMAIL =
  /(?<![\p{L}\p{M}\p{N}._%+'’&~-])[\p{L}\p{M}\p{N}._%+'’&~-]+(?:[@＠]|\s?[[({]\s?at\s?[\])}]\s?)[\p{L}\p{M}\p{N}-]+(?:(?:\.|\s?[[({]\s?dot\s?[\])}]\s?)[\p{L}\p{M}\p{N}-]+)+/giu;
/** Digits that may be one phone number: together, or parted by a space, a dash, a dot or brackets. */
const DIGITS = /(?<!\p{Nd}|\p{Nd}[,:/])[+＋(]?\p{Nd}(?:[ \u00a0().\u2010-\u2015-]{0,3}\p{Nd})+/gu;
const DATE = /^(?:(?:19|20)\d\d[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.](?:19|20)\d\d)(?!\d)/;

export const ADDRESS_HIDDEN = '(address hidden)';
export const NUMBER_HIDDEN = '(number hidden)';

/** Ten digits or more, or eight after a "+". Dates, years and a range of pay are left alone. */
function hideNumber(match: string): string {
  const [date] = DATE.exec(match) ?? [];
  if (date) return date + match.slice(date.length).replace(DIGITS, hideNumber);
  const groups = match.match(/\p{Nd}+/gu) ?? [];
  const digits = groups.join('').length;
  if (digits < (/^[+＋]/.test(match) ? 8 : 10)) return match;
  if (groups.every((group) => /^(?:19|20)\d\d$/.test(group))) return match;
  const isRange = /^\d+000 ?[\u2010-\u2015-] ?\d+000$/.test(match);
  return isRange ? match : NUMBER_HIDDEN;
}

/** Email addresses and phone numbers taken out. Always before cutting, so no end of one is left. */
export const withoutContacts = (text: string) =>
  text.replace(EMAIL, ADDRESS_HIDDEN).replace(DIGITS, hideNumber);
