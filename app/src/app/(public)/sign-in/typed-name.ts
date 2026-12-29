/** Addresses anybody in a company may answer: no person's name is in them. */
const SHARED = new Set(
  'info hello contact admin careers career jobs job hiring team office mail email support sales work resume me the official'.split(
    ' ',
  ),
);
/** Mail anybody can have. The part after the @ is not where the person works. */
const PERSONAL =
  /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|rediffmail|icloud|me|mac|proton|protonmail|pm|zoho|zohomail|aol|gmx|mail)$/;

const titled = (word: string) => word[0]!.toUpperCase() + word.slice(1).toLowerCase();

/**
 * The first name in an address as it is typed, for the example beside the form: "asha.rao@" is Asha.
 * Null when it is not plainly a name. It never leaves the browser.
 */
export function nameIn(email: string): string | null {
  const first = /^[\p{L}]+/u.exec(email.trim())?.[0] ?? '';
  if (first.length < 3 || first.length > 14 || SHARED.has(first.toLowerCase())) return null;
  return titled(first);
}

/** The company in a work address: "priya@tidewater.example" is Tidewater. Null for personal mail. */
export function companyIn(email: string): string | null {
  const domain = /@([\p{L}\p{N}-]+)\.[\p{L}.]{2,}$/u.exec(email.trim())?.[1] ?? '';
  if (domain.length < 2 || domain.length > 20 || PERSONAL.test(domain.toLowerCase())) return null;
  return domain.split('-').filter(Boolean).map(titled).join(' ') || null;
}
