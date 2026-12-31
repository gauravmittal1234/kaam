import { linesOf } from '@/lib/posting-signs';
import { indiaCityOf } from '@/modules/roles/location';
import type { FeedPay, PayInterval } from '@/ports/job-feed';

/** Reading a posting's own words with rules alone. No AI, no database; safe in the browser. */

const fold = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** Whether `value` is in `text` as written, but for spacing and capitals. */
export const holds = (text: string, value: string): boolean =>
  fold(value) !== '' && fold(text).includes(fold(value));

export { linesOf } from '@/lib/posting-signs';

// --- pay ---------------------------------------------------------------------------------

/** Written before the figure by its code or its sign. A code is read in capitals: "CAD", not "cad". */
const CODES =
  'aed|sgd|aud|cad|nzd|chf|jpy|sar|qar|omr|kwd|bhd|hkd|myr|thb|idr|php|vnd|lkr|bdt|npr|cny|krw|sek|nok|dkk|pln|czk|ils|zar|ngn|kes|egp|brl|mxn|try';
const DOLLARS: Record<string, string> = { s: 'SGD', a: 'AUD', c: 'CAD', hk: 'HKD', nz: 'NZD' };
const SIGN = `(?:₹|\\brs\\.?|\\binr\\b|us\\$|\\b(?:hk|nz|s|a|c)\\$|\\$|\\busd\\b|€|\\beur\\b|£|\\bgbp\\b|\\b(?:${CODES})\\b)`;
const UNIT = '(?:lpa|lakhs?|lacs?|crores?|cr|l|k|लाख|करोड़|हज़ार|हजार)(?![a-z])';
const FIGURE = `(${SIGN})?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${UNIT})?(?:\\s*/-)?`;
const PER =
  '(?:\\s*(?:/|\\bper\\b|\\ban?\\b|\\bp\\.?\\s?(?=[am]\\b))\\s*(annum|year|yr|a\\b|month|mo\\b|m\\b|week|day|hour|hr)\\b\\.?|\\s*(yearly|annually|monthly|daily|hourly|weekly|प्रति माह|महीना|सालाना))?';
const PAY = new RegExp(
  `(up\\s?to\\s+|from\\s+|starting(?:\\s+at)?\\s+)?${FIGURE}(?:\\s*(?:-|–|—|\\bto\\b|से)\\s*${FIGURE})?${PER}`,
  'giu',
);

const TIMES: [RegExp, number][] = [
  [/^(lpa|lakhs?|lacs?|l|लाख)$/i, 100_000],
  [/^(crores?|cr|करोड़)$/i, 10_000_000],
  [/^(k|हज़ार|हजार)$/i, 1000],
];
const PERIODS: [RegExp, PayInterval][] = [
  [/^(annum|year|yr|a|yearly|annually|सालाना)$/i, 'year'],
  [/^(month|mo|m|monthly|प्रति माह|महीना)$/i, 'month'],
  [/^(week|weekly)$/i, 'week'],
  [/^(day|daily)$/i, 'day'],
  [/^(hour|hr|hourly)$/i, 'hour'],
];
const timesOf = (unit: string | undefined) =>
  TIMES.find(([pattern]) => unit && pattern.test(unit))?.[1] ?? 1;

const IS_CODE = new RegExp(`^(?:${CODES})$`, 'i');
function currencyOf(sign: string | undefined): string {
  if (!sign) return 'INR';
  if (IS_CODE.test(sign)) return sign.toUpperCase();
  const dollars = /^([a-z]+)\$$/i.exec(sign)?.[1]?.toLowerCase();
  if (dollars && DOLLARS[dollars]) return DOLLARS[dollars];
  if (/\$|usd/i.test(sign)) return 'USD';
  if (/€|eur/i.test(sign)) return 'EUR';
  if (/£|gbp/i.test(sign)) return 'GBP';
  return 'INR';
}

function payOf(match: RegExpMatchArray, before: string, isTyped: boolean): FeedPay | null {
  const [, lead, signA, first, unitA, signB, second, unitB, per, perWord] = match;
  const sign = signA ?? signB;
  const unit = unitB ?? unitA;
  const period = per ?? perWord;
  // A bare number is an age, a year or a headcount.
  if (!sign && !unit && !(isTyped && period && Number(first?.replace(/,/g, '')) >= 1000))
    return null;
  // "CAD 2020" is a program and a year; as pay it has a period.
  if (sign && IS_CODE.test(sign) && !isTyped && (sign !== sign.toUpperCase() || !period))
    return null;
  if (!sign && /^(l|k|cr)$/i.test(unit ?? '') && !period) return null;
  const amount = (text: string | undefined, own: string | undefined) =>
    text === undefined ? null : Math.round(Number(text.replace(/,/g, '')) * timesOf(own ?? unit));
  const low = amount(first, unitA);
  const high = amount(second, unitB);
  if (low === null || low < 1 || (high ?? low) < low || (high ?? low) > 2_147_483_647) return null;
  const isYearly = /lpa/i.test(unit ?? '') || /\b(ctc|per annum|annual)\b[^\d]*$/i.test(before);
  const interval =
    PERIODS.find(([pattern]) => period && pattern.test(period))?.[1] ??
    (isYearly ? 'year' : 'unstated');
  const isTop = /^up/i.test(lead ?? '');
  return {
    min: isTop && high === null ? null : low,
    max: high ?? (lead && !isTop ? null : low),
    currency: currencyOf(sign),
    interval,
  };
}

function paysIn(line: string, isTyped = false): { pay: FeedPay; text: string }[] {
  return [...line.matchAll(PAY)].flatMap((match) => {
    const pay = payOf(match, line.slice(0, match.index), isTyped);
    return pay ? [{ pay, text: match[0].trim() }] : [];
  });
}

/**
 * Pay as somebody typed it into the box for pay: "18 to 25 LPA", "AED 25,000 a month". A figure
 * with a period and no currency is rupees, which is shown to them. Null when it is no figure.
 */
export const readPay = (text: string): FeedPay | null => {
  // "25,000 AED a month" is written both ways round.
  const turned = text.replace(CODE_AFTER, '$2 $1');
  return paysIn(turned, true)[0]?.pay ?? null;
};
const CODE_AFTER = new RegExp(
  `(\\d[\\d,.]*\\s*(?:k\\b)?)\\s*\\b(${CODES}|usd|eur|gbp|inr)\\b`,
  'gi',
);

const PAY_WORD =
  /\b(salary|ctc|pay|package|compensation|stipend|remuneration|budget|earn(ings)?)\b|वेतन|सैलरी|तनख्वाह/i;
const NOT_PAY =
  /\b(fees?|deposit|charges?|raised|funding|funded|revenue|valuation|turnover|gmv|arr|aum|customers?|users?|transactions?|process(es|ed)?)\b|शुल्क|फीस/i;

/** The pay a posting states, in its own words. Null when it gives none. */
export function payIn(text: string): string | null {
  const lines = linesOf(text).filter((line) => !NOT_PAY.test(line));
  for (const line of lines.filter((item) => PAY_WORD.test(item))) {
    const [found] = paysIn(line);
    if (found) return found.text;
  }
  for (const line of lines) {
    const found = paysIn(line).find((item) => /\d\s*lpa\b/i.test(item.text));
    if (found) return found.text;
  }
  return null;
}

// --- places and state -----------------------------------------------------------------------

/** "Pune, Mumbai" is two places; "Bengaluru, India" is one. */
export function splitPlaces(text: string): string[] {
  const whole = text.replace(/\s+/g, ' ').trim();
  if (!whole) return [];
  const firm = whole.split(/\s*[;|/]\s*/).filter(Boolean);
  const names = firm.flatMap((part) => {
    const pieces = part.split(/\s*,\s*|\s+(?:or|and)\s+/).filter(Boolean);
    return pieces.length > 1 && pieces.every((piece) => indiaCityOf(piece)) ? pieces : [part];
  });
  const seen = new Set<string>();
  return names
    .filter((name) => !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()))
    .map((name) => name.slice(0, 200))
    .slice(0, 20);
}

const CLOSED =
  /no longer (accepting|available|open|active|taking)|\b(position|role|job|vacancy|opening|posting) (has been|is|was) (now )?(filled|closed|expired)|\bapplications? (are|is|have|has) (now |been )*closed\b|\bjob (has )?expired\b/i;

/** The line in which a posting says that it is over. */
export const closedLineIn = (text: string): string | null =>
  linesOf(text)
    .find((line) => CLOSED.test(line))
    ?.slice(0, 160) ?? null;

/** Lists as people type them in a post, with "-", "*" or a tick, as the bullets we show. */
export const withBullets = (text: string): string =>
  text.replace(/^[ \t]*(?:[-–*·●▪►➤✓✔✅👉]\uFE0F?)[ \t]+(?=\S)/gmu, '• ');
