import { companyKey } from '@/lib/company-name';
import type { Places } from './known';

/** What ties a candidate to a company by their own profile. Their employers come first. */
export interface CompanyLink {
  kind: 'worked' | 'studied';
  /** The employer or college as their profile has it. */
  place: string;
}

/** Names must be the same, by the rule that groups connections: never "close enough". */
export function linkTo(companyName: string, places: Places): CompanyLink | null {
  const key = companyKey(companyName);
  if (key === null) return null;
  const same = (place: string) => companyKey(place) === key;
  const worked = places.work.find(same);
  if (worked) return { kind: 'worked', place: worked };
  const studied = places.college.find(same);
  return studied ? { kind: 'studied', place: studied } : null;
}
