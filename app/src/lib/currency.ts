/**
 * The currency pay is said in, by the country the work is in. Nothing here turns one currency
 * into another: no rate is known, so pay in two currencies is never compared.
 */

export const HOME = 'INR';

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
};
const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');

/** Rupees first, then those people here meet most, then the rest by letter. */
const FIRST = ['INR', 'USD', 'AED', 'SGD', 'GBP', 'EUR', 'SAR', 'QAR', 'AUD', 'CAD'];
export const CURRENCIES: readonly string[] = [
  ...FIRST,
  ...Object.values(BY_COUNTRY)
    .filter((code) => !FIRST.includes(code))
    .sort(),
];
export const isCurrency = (code: string): boolean => CURRENCIES.includes(code);

/** Null: we do not know the usual one there. */
export const currencyOf = (country: string): string | null =>
  EURO.includes(country) ? 'EUR' : (BY_COUNTRY[country] ?? null);

const names = new Intl.DisplayNames(['en-GB'], { type: 'currency' });
/** "UAE dirham" is what "United Arab Emirates Dirham" is called. */
export const currencyName = (code: string): string =>
  code === 'AED' ? 'UAE Dirham' : (names.of(code) ?? code);
