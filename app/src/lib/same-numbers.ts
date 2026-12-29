const WORDS = 'two three four five six seven eight nine ten eleven twelve'.split(' ');
const IN_WORDS = new RegExp(`\\b(?:${WORDS.join('|')})\\b`, 'gi');

/** Every number in a text, small ones and those in words too. "One" is mostly not a number. */
const numbersOf = (text: string): string[] =>
  text
    .replace(IN_WORDS, (word) => String(WORDS.indexOf(word.toLowerCase()) + 2))
    .match(/\d[\d,]*(?:\.\d+)?/g)
    ?.map((number) => number.replace(/,/g, '')) ?? [];

/**
 * Whether each number of `text` also stands in `source`. For words said again on somebody's
 * behalf, where "from 12 minutes to 3" for "to 5" would be a claim they never made.
 */
export function hasOnlyNumbersOf(text: string, source: string): boolean {
  const known = new Set(numbersOf(source));
  return numbersOf(text).every((number) => known.has(number));
}
