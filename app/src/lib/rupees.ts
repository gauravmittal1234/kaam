/** Money in words people here use. Whole units in and out. Safe to import anywhere. */

const LAKH = 100_000;
const CRORE = 10_000_000;

/** "₹38,00,000", in lakh grouping. */
export const formatRupees = (amount: number): string =>
  `₹${Math.round(amount).toLocaleString('en-IN')}`;

/** One figure or a range. A null end was not given: "From", "Up to". */
export interface MoneyRange {
  min: number | null;
  max: number | null;
  /** Default INR. */
  currency?: string;
  /** What it is paid for: year, month, day and so on. None for a sum paid once. */
  interval?: string | null;
}

export interface MoneyText {
  /** "₹45 to 60 lakh a year". */
  text: string;
  /** The same with every digit, only when `text` had to round or says thousands as "k". */
  exact: string | null;
}

const PERIOD: Record<string, string> = {
  year: ' a year',
  month: ' a month',
  week: ' a week',
  day: ' a day',
  hour: ' an hour',
  project: ' for the project',
  unstated: ' (the posting does not say per what period)',
};
/** Pay for a short time is read in rupees, however large it is. */
const IN_RUPEES = new Set(['month', 'week', 'day', 'hour']);

function otherCurrency(amount: number, currency: string, maximumFractionDigits = 0): string {
  try {
    // Grouped in thousands, with a symbol that names the country.
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits,
    }).format(amount);
  } catch {
    // A currency code this runtime does not know.
    return `${currency} ${amount.toLocaleString('en-GB')}`;
  }
}

/** Every digit of a sum in any currency: "₹38,00,000", "US$90,000". */
export const fullAmount = (amount: number, currency = 'INR'): string =>
  currency === 'INR' ? formatRupees(amount) : otherCurrency(amount, currency);

/** Words around one or two figures that are already written. */
function join(min: string | null, max: string | null, isShared: boolean): string {
  if (min !== null && max !== null) {
    if (min === max) return min;
    // "₹45 to 60 lakh": the unit and the sign are said once.
    return isShared ? `${min.replace(/ \w+$/, '')} to ${max.replace('₹', '')}` : `${min} to ${max}`;
  }
  if (max !== null) return `Up to ${max}`;
  return min === null ? '' : `From ${min}`;
}

/**
 * The one way money is written on screen: lakh (crore from one crore up) with at most two
 * decimals. Amounts under one lakh, and pay by the month or shorter, stay in rupees. Use
 * `<Money>` to show it, so that a rounded figure keeps its exact one beside it.
 */
export function writeMoney({ min, max, currency = 'INR', interval }: MoneyRange): MoneyText {
  const period = interval ? (PERIOD[interval] ?? '') : '';
  const write = (each: (amount: number) => string, isShared = false) => {
    const words = join(min === null ? null : each(min), max === null ? null : each(max), isShared);
    return words && `${words}${period}`;
  };
  if (currency !== 'INR') {
    const whole = write((amount) => otherCurrency(amount, currency));
    // "US$90k to 120k": from ten thousand up, where the last three noughts say nothing.
    if ([min, max].some((amount) => amount !== null && amount < 10_000))
      return { text: whole, exact: null };
    const thousands = (amount: number) =>
      `${otherCurrency(Math.round(amount / 100) / 10, currency, 1)}k`;
    const from = min === null ? null : thousands(min);
    const to = max === null ? null : thousands(max);
    const words = join(
      from,
      from !== null && from !== to ? (to?.replace(/^\D+/, '') ?? null) : to,
      false,
    );
    return { text: words && `${words}${period}`, exact: whole || null };
  }
  const full = write(formatRupees);
  if (interval && IN_RUPEES.has(interval)) return { text: full, exact: null };

  // Two decimals can carry 99.996 lakh over to 100: that is one crore.
  const hundredths = (amount: number, unit: number) => Math.round((amount / unit) * 100);
  const unitOf = (amount: number) =>
    amount < LAKH ? 1 : amount >= CRORE || hundredths(amount, LAKH) >= 10_000 ? CRORE : LAKH;
  const short = (amount: number) => {
    const unit = unitOf(amount);
    if (unit === 1) return formatRupees(amount);
    return `₹${hundredths(amount, unit) / 100} ${unit === LAKH ? 'lakh' : 'crore'}`;
  };
  const isRounded = [min, max].some((amount) => {
    if (amount === null) return false;
    const unit = unitOf(amount);
    return unit !== 1 && (hundredths(amount, unit) * unit) / 100 !== amount;
  });
  const isShared = min !== null && max !== null && unitOf(min) !== 1 && unitOf(min) === unitOf(max);
  return { text: write(short, isShared), exact: isRounded ? full : null };
}

/**
 * The same as plain text that never rounds: whole rupees where lakh would lose something.
 * For the terms of an offer, a message to a company, and an assistant's answer.
 */
export function moneyInWords(range: MoneyRange): string {
  const { text, exact } = writeMoney(range);
  return exact ?? text;
}

/** The same in any currency: "₹38 lakh", "AED 300,000". */
export const shortAmount = (amount: number, currency = 'INR'): string =>
  moneyInWords({ min: amount, max: amount, currency });

/** One sum the same way: "₹38 lakh", "₹1.2 crore", "₹45,000". */
export const shortRupees = (amount: number): string => moneyInWords({ min: amount, max: amount });

const ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const underHundred = (n: number): string =>
  n < 20 ? (ONES[n] ?? '') : [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join('-');

/** A sum the way a cheque says it: 4850000 is "Forty-eight lakh fifty thousand rupees". */
export function rupeesSpelled(amount: number): string {
  let rest = Math.round(amount);
  const parts: string[] = [];
  const crores = Math.floor(rest / CRORE);
  if (crores > 0) parts.push(`${rupeesSpelled(crores).replace(/ rupees?$/, '')} crore`);
  rest %= CRORE;
  for (const [unit, name] of [
    [LAKH, 'lakh'],
    [1000, 'thousand'],
    [100, 'hundred'],
  ] as const) {
    if (rest >= unit) parts.push(`${underHundred(Math.floor(rest / unit))} ${name}`);
    rest %= unit;
  }
  if (rest > 0) parts.push(underHundred(rest));
  const words = (parts.join(' ') || 'zero').toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${words === 'one' ? 'rupee' : 'rupees'}`;
}

/** What someone typed as a whole number of rupees: "38,00,000" is 3800000. Null when empty, NaN when not a number. */
export function parseRupees(text: string): number | null {
  const plain = text.replace(/[₹,\s]/g, '');
  if (!plain) return null;
  return /^\d{1,12}$/.test(plain) ? Number(plain) : Number.NaN;
}

/** The same in another currency: "AED 300,000", "$90,000" and "90k" are what they say. */
export function parseAmount(text: string, currency: string): number | null {
  const plain = text
    .replace(new RegExp(`^\\s*${currency}|${currency}\\s*$`, 'i'), '')
    .replace(/[\p{Sc},\s]/gu, '')
    .toLowerCase();
  if (!plain) return text.trim() ? Number.NaN : null;
  if (/^\d{1,6}(?:\.\d)?k$/.test(plain)) return Math.round(Number(plain.slice(0, -1)) * 1000);
  return /^\d{1,12}$/.test(plain) ? Number(plain) : Number.NaN;
}

/** Whole rupees as the lakh figure someone would type, to the rupee: 4250000 is "42.5". */
export function lakhOf(rupees: number): string {
  const rest = String(rupees % LAKH)
    .padStart(5, '0')
    .replace(/0+$/, '');
  return `${Math.floor(rupees / LAKH)}${rest ? `.${rest}` : ''}`;
}

/** A figure typed in lakh, in whole rupees: "42.5" is 4250000. Null when empty, NaN when not a number. */
export function parseLakh(text: string): number | null {
  const plain = text.replace(/[₹,\s]/g, '').replace(/(?:lakhs?|lacs?)$/i, '');
  if (!plain) return text.trim() ? Number.NaN : null;
  // Five decimals of a lakh are single rupees.
  return /^\d{1,9}(\.\d{1,5})?$/.test(plain) ? Math.round(Number(plain) * LAKH) : Number.NaN;
}
