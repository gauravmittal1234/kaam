/** Currencies as people and postings write them. No rates: nothing is converted. Safe anywhere. */

/** The currency of a person who has not chosen another. */
export const HOME_CURRENCY = 'INR';
/** The ones offered to choose from, the most usual first. */
export const PAY_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'SGD', 'AED', 'PLN'];

const NAME: Record<string, string> = {
  INR: 'Indian rupees',
  USD: 'US dollars',
  EUR: 'Euros',
  GBP: 'British pounds',
  CAD: 'Canadian dollars',
  AUD: 'Australian dollars',
  SGD: 'Singapore dollars',
  AED: 'UAE dirhams',
  PLN: 'Polish zloty',
  RON: 'Romanian lei',
  NOK: 'Norwegian kroner',
  SEK: 'Swedish kronor',
  HUF: 'Hungarian forints',
};
export const currencyName = (code: string): string => NAME[code] ?? code;

/** Codes read in a text beside a figure. The usual four have signs of their own as well. */
export const OTHER_CODES =
  'aed|sgd|aud|cad|nzd|chf|jpy|sar|qar|omr|kwd|bhd|hkd|myr|thb|idr|php|vnd|lkr|bdt|npr|cny|krw|sek|nok|dkk|pln|czk|ils|zar|ngn|kes|egp|brl|mxn|try';
const DOLLARS: Record<string, string> = { s: 'SGD', a: 'AUD', c: 'CAD', hk: 'HKD', nz: 'NZD' };
/** What stands before a figure of money, for a pattern that ignores capitals. */
export const MONEY_SIGN = `(?:₹|\\brs\\.?|\\binr\\b|us\\$|\\b(?:hk|nz|s|a|c)\\$|\\$|\\busd\\b|€|\\beur\\b|£|\\bgbp\\b|\\b(?:${OTHER_CODES})\\b)`;
const IS_OTHER = new RegExp(`^(?:${OTHER_CODES})$`, 'i');
export const isOtherCode = (sign: string): boolean => IS_OTHER.test(sign);

/** "US$" is USD, "aed" is AED. Without a sign it is rupees. */
export function currencyOf(sign: string | undefined): string {
  if (!sign) return HOME_CURRENCY;
  if (isOtherCode(sign)) return sign.toUpperCase();
  const dollars = /^([a-z]+)\$$/i.exec(sign)?.[1]?.toLowerCase();
  if (dollars && DOLLARS[dollars]) return DOLLARS[dollars];
  if (/\$|usd/i.test(sign)) return 'USD';
  if (/€|eur/i.test(sign)) return 'EUR';
  if (/£|gbp/i.test(sign)) return 'GBP';
  return HOME_CURRENCY;
}

/** Every currency a text names beside a figure. */
export function currenciesIn(text: string): string[] {
  const near = new RegExp(
    `(${MONEY_SIGN})\\s*\\d|\\d\\s*(₹|€|£|\\b(?:usd|eur|gbp|inr|${OTHER_CODES})\\b)`,
    'gi',
  );
  return [...new Set([...text.matchAll(near)].map((match) => currencyOf(match[1] ?? match[2])))];
}

/** A plain amount as somebody types it: "150,000", "$150k". Null when empty, NaN when it is none. */
export function parseAmount(typed: string): number | null {
  if (!typed.trim()) return null;
  const [, figure = '', thousand] =
    /^[^\d.,-]*(\d[\d,\s]*(?:\.\d+)?)\s*(k)?$/i.exec(typed.trim()) ?? [];
  const amount = Number(figure.replace(/[,\s]/g, '') || Number.NaN) * (thousand ? 1000 : 1);
  return Number.isInteger(amount) ? amount : Number.NaN;
}
