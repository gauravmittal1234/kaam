/**
 * The years of work a person wrote themself: "Product manager with 7+ years of experience". The
 * same rule as on the web resume, so the two never say different things. Safe to import anywhere.
 */
const NUMBER_WORDS =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'.split(
    ' ',
  );
const STATED = new RegExp(
  `(?<![\\p{L}\\d.,-])((?:(?:over|more than|nearly|almost|around)\\s)?(?:\\d{1,2}(?:\\.\\d)?|${NUMBER_WORDS.join('|')})\\s?\\+?\\s?(?:years|year|yrs|yr))['’]?\\s(?=(?:of|in|as|across|with|building|leading|managing|working|running|selling|teaching)\\b|(?:\\p{L}+\\s){0,2}experience\\b)`,
  'giu',
);

/** "7+ years", from the first text that says it. A span of something else is not taken. */
export function statedYears(texts: readonly (string | null)[]): string | null {
  for (const text of texts) {
    for (const match of (text ?? '').matchAll(STATED)) {
      const before = (text ?? '').slice(0, match.index);
      if (/\b(?:last|past|next|first|every|within|in|after|the)\s$/i.test(before)) continue;
      return (match[1] ?? '').toLowerCase();
    }
  }
  return null;
}

/** The same as a whole number, as a form asks for it. */
export function statedYearsNumber(texts: readonly (string | null)[]): number | null {
  const said = statedYears(texts);
  if (said === null) return null;
  const digits = /\d+(?:\.\d)?/.exec(said)?.[0];
  return digits
    ? Math.floor(Number(digits))
    : NUMBER_WORDS.findIndex((word) => new RegExp(`\\b${word}\\b`, 'i').test(said)) + 1;
}
