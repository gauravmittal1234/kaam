import { COMPANY_ALIASES, companyKey } from '@/lib/company-name';

/** Which company on Rolish a name in a connections file means. How names compare is in `@/lib/company-name`. */

export { COMPANY_ALIASES, companyKey };

/** The one company on Rolish with this key. Null when none has it, or more than one. */
export function rolishCompanyForKey(
  key: string,
  companies: readonly { id: number; name: string }[],
  aliases: Readonly<Record<string, string>> = COMPANY_ALIASES,
): number | null {
  const same = companies.filter((company) => companyKey(company.name, aliases) === key);
  return same.length === 1 ? (same[0] as { id: number }).id : null;
}
