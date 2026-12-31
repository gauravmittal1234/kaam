/**
 * Currencies: the one list of them, their names, and how people and postings write them. No rates:
 * nothing is ever converted, and pay in two currencies is never compared. Safe anywhere.
 */

/** The currency of a person who has not chosen another. */
export const HOME_CURRENCY = 'INR';

/** In the words of a sentence: "paid in UAE dirhams". */
const NAME: Record<string, string> = {
  INR: 'Indian rupees',
  USD: 'US dollars',
  AED: 'UAE dirhams',
  SGD: 'Singapore dollars',
  GBP: 'British pounds',
  EUR: 'Euros',
  SAR: 'Saudi riyals',
  QAR: 'Qatari riyals',
  AUD: 'Australian dollars',
  CAD: 'Canadian dollars',
  BDT: 'Bangladeshi taka',
  BHD: 'Bahraini dinars',
  BRL: 'Brazilian reais',
  CHF: 'Swiss francs',
  CNY: 'Chinese yuan',
  CZK: 'Czech koruna',
  DKK: 'Danish kroner',
  EGP: 'Egyptian pounds',
  HKD: 'Hong Kong dollars',
  HUF: 'Hungarian forints',
  IDR: 'Indonesian rupiah',
  ILS: 'Israeli shekels',
  JPY: 'Japanese yen',
  KES: 'Kenyan shillings',
  KRW: 'South Korean won',
  KWD: 'Kuwaiti dinars',
  LKR: 'Sri Lankan rupees',
  MXN: 'Mexican pesos',
  MYR: 'Malaysian ringgit',
  NGN: 'Nigerian naira',
  NOK: 'Norwegian kroner',
  NPR: 'Nepalese rupees',
  NZD: 'New Zealand dollars',
  OMR: 'Omani rials',
  PHP: 'Philippine pesos',
  PKR: 'Pakistani rupees',
  PLN: 'Polish zloty',
  RON: 'Romanian lei',
  SEK: 'Swedish kronor',
  THB: 'Thai baht',
  TRY: 'Turkish lira',
  TWD: 'Taiwan dollars',
  VND: 'Vietnamese dong',
  ZAR: 'South African rand',
};
export const currencyName = (code: string): string => NAME[code] ?? code;
/** The ones to choose from: rupees first, then those people here meet most, then by letter. */
export const PAY_CURRENCIES: readonly string[] = Object.keys(NAME);
export const isCurrency = (code: string): boolean => PAY_CURRENCIES.includes(code);

/** What pay is said in where the work is, by country. */
const BY_COUNTRY: Record<string, string> = {
  IN: 'INR',
  US: 'USD',
  GB: 'GBP',
  AE: 'AED',
  SG: 'SGD',
  SA: 'SAR',
  QA: 'QAR',
  KW: 'KWD',
  BH: 'BHD',
  OM: 'OMR',
  AU: 'AUD',
  NZ: 'NZD',
  CA: 'CAD',
  CH: 'CHF',
  JP: 'JPY',
  HK: 'HKD',
  CN: 'CNY',
  KR: 'KRW',
  TW: 'TWD',
  MY: 'MYR',
  TH: 'THB',
  PH: 'PHP',
  ID: 'IDR',
  VN: 'VND',
  SE: 'SEK',
  DK: 'DKK',
  NO: 'NOK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  TR: 'TRY',
  IL: 'ILS',
  ZA: 'ZAR',
  NG: 'NGN',
  KE: 'KES',
  EG: 'EGP',
  BR: 'BRL',
  MX: 'MXN',
  LK: 'LKR',
  NP: 'NPR',
  PK: 'PKR',
  BD: 'BDT',
};
const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
/** Null: we do not know the usual one there. */
export const currencyOfCountry = (country: string): string | null =>
  EURO.includes(country) ? 'EUR' : (BY_COUNTRY[country] ?? null);

/**
 * Codes read in a text beside a figure. The usual four have signs of their own as well, and "Ron"
 * is a name.
 */
const HAS_SIGN = ['INR', 'USD', 'EUR', 'GBP', 'RON'];
export const OTHER_CODES = PAY_CURRENCIES.filter((code) => !HAS_SIGN.includes(code))
  .join('|')
  .toLowerCase();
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
