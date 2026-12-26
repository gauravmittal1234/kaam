/**
 * For tests. Every figure in a drafted counter must be one the candidate, the offer or the
 * postings gave. Drafts are built so that this holds, and this checks it from outside. It
 * reads figures the way people here write money (₹48,00,000, 48 lakh, 48L, 48 LPA,
 * 1.2 crore, 5%) and reports the rest, including sums nobody gave and figures in words.
 */

type Period = 'year' | 'month' | 'day';
interface Figure {
  written: string;
  /** "%": a percentage. "n": an amount or a count. */
  key: string;
  period: Period | null;
}

const UNITS: [RegExp, number][] = [
  [/^(lakhs?|lacs?|l|lpa)$/i, 100_000],
  [/^(crores?|cr)$/i, 10_000_000],
  [/^(thousand|k)$/i, 1000],
  [/^(million|mn|m)$/i, 1_000_000],
];
const UNIT = '(?:lakhs?|lacs?|lpa|l|crores?|cr|thousand|k|million|mn|m)(?![a-z])';
const NUMBER = '\\d[\\d,]*(?:\\.\\d+)?';
const FIGURE = new RegExp(`(${NUMBER})(?:[\\s-]*(%|percent|per cent|${UNIT}))?`, 'gi');
/** "45 to 62 lakh": the first figure takes the unit of the second. */
const RANGE_TAIL = new RegExp(
  `^\\s*(?:to|and|-|–|—|or)\\s*(?:₹|rs\\.?|inr)?\\s*${NUMBER}\\s*(%|percent|per cent|${UNIT})`,
  'i',
);
const PERIODS: [RegExp, Period][] = [
  [
    /^\s*(?:lpa|p\.?a\.?(?![a-z])|(?:a|per|each|every|\/)\s*(?:year|annum)|yearly|annually)/i,
    'year',
  ],
  [/^\s*(?:(?:a|per|each|every|\/)\s*month|monthly)/i, 'month'],
  [/^\s*(?:(?:a|per|each|every|\/)\s*day|daily)/i, 'day'],
];

const WORDS =
  'half|quarter|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|few|couple';
const IN_WORDS = new RegExp(
  `\\b(?:${WORDS})(?:[\\s-]+(?:a|an|of|and|${WORDS}))*[\\s-]+(?:lakhs?|lacs?|crores?|thousand|million|percent|per\\s+cent)\\b`,
  'gi',
);

function read(text: string): Figure[] {
  const found: Figure[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const digits = match[1] as string;
    const after = text.slice(match.index + match[0].length);
    const unit = match[2] ?? RANGE_TAIL.exec(after)?.[1] ?? '';
    const plain = Number(digits.replace(/,/g, ''));
    const isPercent = /^(%|per)/i.test(unit);
    const scale = isPercent ? 1 : (UNITS.find(([pattern]) => pattern.test(unit))?.[1] ?? 1);
    const period = /^lpa$/i.test(unit)
      ? 'year'
      : (PERIODS.find(([pattern]) => pattern.test(after))?.[1] ?? null);
    found.push({
      written: match[0].trim(),
      // Kept to paise, so 52.1 lakh is exactly 5210000.
      key: `${isPercent ? '%' : 'n'}${Math.round(plain * scale * 10_000) / 10_000}`,
      period,
    });
  }
  return found;
}

/** The figures in `text` that are not in any of `facts`, as written. Empty when all are. */
export function figureProblems(text: string, facts: string[]): string[] {
  const known = new Map<string, Set<Period | null>>();
  for (const { key, period } of facts.flatMap(read)) {
    known.set(key, (known.get(key) ?? new Set()).add(period));
  }
  const problems = read(text)
    .filter(({ key, period }) => {
      const periods = known.get(key);
      if (!periods) return true;
      // A yearly figure called a monthly one is a different figure.
      return period !== null && !periods.has(period) && [...periods].some((each) => each !== null);
    })
    .map((figure) => figure.written);
  for (const match of text.matchAll(IN_WORDS)) {
    if (!facts.some((fact) => fact.toLowerCase().includes(match[0].toLowerCase()))) {
      problems.push(match[0]);
    }
  }
  // Digits of other scripts are not read above, so they are not let through.
  problems.push(...(text.match(/(?![0-9])\p{Nd}+/gu) ?? []));
  return problems;
}

/** True when `text` states this amount of rupees, however it is written. */
export const statesAmount = (text: string, amount: number): boolean =>
  read(text).some((figure) => figure.key === `n${amount}`);
