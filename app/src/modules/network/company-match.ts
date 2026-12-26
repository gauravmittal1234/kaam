/**
 * Matching a company name typed in a file to a company on Kaam. Careful on purpose:
 * two names match only when they are the same words once case, punctuation and legal
 * endings ("Pvt Ltd", "Inc") are set aside, or when a hand-kept alias says so. There is
 * no "close enough": a wrong link would tell a candidate they know someone at a company
 * where they do not.
 */

const LEGAL_ENDINGS = new Set([
  'pvt',
  'private',
  'ltd',
  'limited',
  'inc',
  'incorporated',
  'llp',
  'llc',
  'corp',
  'corporation',
  'plc',
  'gmbh',
]);

/**
 * Other names a company is known by, as keys: `{ 'other name': 'the name on kaam' }`.
 * Add an entry only when the two are known to be the same company. Empty for now.
 */
export const COMPANY_ALIASES: Readonly<Record<string, string>> = {};

/** The form of a company name that is compared. Null when nothing is left. */
export function companyKey(
  name: string,
  aliases: Readonly<Record<string, string>> = COMPANY_ALIASES,
): string | null {
  const words = name
    .normalize('NFKC')
    .toLowerCase()
    // Our own marker on sample companies.
    .replace(/\(fictional\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  while (words.length > 0 && LEGAL_ENDINGS.has(words[words.length - 1] as string)) words.pop();
  if (words.length === 0) return null;
  const key = words.join(' ').slice(0, 200);
  return Object.hasOwn(aliases, key) ? (aliases[key] as string) : key;
}

/** The one company on Kaam with this key. Null when none has it, or more than one. */
export function kaamCompanyForKey(
  key: string,
  companies: readonly { id: number; name: string }[],
  aliases: Readonly<Record<string, string>> = COMPANY_ALIASES,
): number | null {
  const same = companies.filter((company) => companyKey(company.name, aliases) === key);
  return same.length === 1 ? (same[0] as { id: number }).id : null;
}
