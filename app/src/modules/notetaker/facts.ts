/**
 * The numbers, days and months in a sentence, in one form whether they were said or written:
 * "forty five lakhs", "₹45 lakh" and "4,500,000" are the same. A note is dropped when it
 * carries one that was not said (`summary.ts`). What this cannot read, such as numbers said in
 * Hindi, does not match either, so the note is left out: that is the safe way to be wrong.
 */

const SMALL = new Map(
  (
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen ' +
    'fifteen sixteen seventeen eighteen nineteen twenty'
  )
    .split(' ')
    .map((word, value) => [word, value]),
);
for (const [index, word] of 'thirty forty fifty sixty seventy eighty ninety'.split(' ').entries()) {
  SMALL.set(word, 30 + index * 10);
}
// "First" is left out: it is mostly a way to begin a sentence.
for (const [index, word] of 'second third fourth fifth sixth seventh eighth ninth tenth'
  .split(' ')
  .entries()) {
  SMALL.set(word, index + 2);
}
const LAKH = 100_000;
const SCALE = new Map([
  ['dozen', 12],
  ['hundred', 100],
  ['thousand', 1000],
  ['lakh', LAKH],
  ['lac', LAKH],
  ['lpa', LAKH],
  ['million', 1_000_000],
  ['crore', 10_000_000],
  ['billion', 1_000_000_000],
]);
/** Only straight after a figure: "45k", "3 cr". */
const SHORT_SCALE = new Map([
  ['k', 1000],
  ['l', LAKH],
  ['cr', 10_000_000],
  ['mn', 1_000_000],
]);
const scaleOf = (word: string | undefined, isAfterFigure: boolean) => {
  const plain = word?.toLowerCase() ?? '';
  return (
    SCALE.get(plain) ??
    SCALE.get(plain.replace(/s$/, '')) ??
    (isAfterFigure ? SHORT_SCALE.get(plain) : undefined)
  );
};

const DAYS = 'monday tuesday wednesday thursday friday saturday sunday'.split(' ');
const MONTHS =
  'january february march april may june july august september october november december'.split(
    ' ',
  );
const NEAR = new Set(['today', 'tonight', 'tomorrow', 'yesterday']);

/** The day or month a word names. Short forms and "may" and "march" need their capital. */
function dateWord(word: string, isSpeech: boolean): string | null {
  const plain = word.toLowerCase();
  if (NEAR.has(plain)) return plain;
  const isCapital = word !== plain;
  const single = plain.replace(/s$/, '');
  for (const name of [...DAYS, ...MONTHS]) {
    const isVerbToo = name === 'may' || name === 'march';
    if (single === name && (isCapital || isSpeech || !isVerbToo)) return name;
    if (isCapital && plain.length >= 3 && plain.length <= 5 && name.startsWith(plain)) return name;
  }
  return null;
}

const FIGURE = /^\d/;
/** Punctuation is kept: it ends an amount, as in "45 lakhs, 6 people". */
const TOKEN = /\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?|\p{L}+|[,;.()/]/gu;

/**
 * `isSpeech` is for the words a note rests on. There the parts of an amount count as well (the
 * 45 of "45 lakhs"): a note that leaves the "lakhs" out says less, not more.
 */
export function factsIn(text: string, isSpeech: boolean): Set<string> {
  const facts = new Set<string>();
  const tokens = text.normalize('NFKC').match(TOKEN) ?? [];
  const smallOf = (word: string | undefined) => SMALL.get(word?.toLowerCase() ?? '');
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at] as string;
    const isFigure = FIGURE.test(token);
    if (!isFigure && smallOf(token) === undefined && scaleOf(token, false) === undefined) {
      const date = dateWord(token, isSpeech);
      if (date) facts.add(date);
      at += 1;
      continue;
    }
    const start = at;
    let total = 0;
    let part = 0;
    let last = Infinity;
    // One amount can be several numbers: "two lakh fifty thousand".
    for (;;) {
      const word = tokens[at];
      const figure = word && FIGURE.test(word) ? Number(word.replaceAll(',', '')) : undefined;
      const small = smallOf(word);
      if (figure !== undefined && part === 0) {
        part = figure;
      } else if (
        small !== undefined &&
        (part === 0 ||
          (part % 100 === 0 && small < 100) ||
          (part % 10 === 0 && part % 100 >= 20 && small < 10))
      ) {
        part += small;
      } else if (word?.toLowerCase() === 'and' && part >= 100 && smallOf(tokens[at + 1])) {
        // "a hundred and five"
      } else {
        const scale = scaleOf(word, FIGURE.test(tokens[at - 1] ?? ''));
        if (scale === undefined || scale >= last) break;
        if (isSpeech && part) facts.add(String(part));
        const amount = Math.round((part || 1) * scale * 100) / 100;
        if (scale === 100) {
          part = amount;
        } else {
          total += amount;
          part = 0;
          last = scale;
        }
      }
      at += 1;
    }
    if (at === start) at += 1;
    const value = total + part;
    const isLoneOne = value === 1 && !isFigure;
    if (!isLoneOne) facts.add(String(value));
    if (isSpeech && part) facts.add(String(part));
  }
  return facts;
}
