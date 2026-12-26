import { isSameCompanyName } from '@/lib/company-name';
import { EMPLOYER_POLICIES, type EmployerPolicy } from './employer-policy-list';

/** The rule Rolish knows of for this employer, or null. Names are compared by the usual rules. */
export function findEmployerPolicy(companyName: string): EmployerPolicy | null {
  return (
    EMPLOYER_POLICIES.find((entry) =>
      entry.names.some((name) => isSameCompanyName(name, companyName)),
    ) ?? null
  );
}
