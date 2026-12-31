import type { FeedRole } from '@/ports/job-feed';
import { prepareRole } from './sync';
import type { MatchableRole } from './types';

/**
 * A job nobody has saved yet, as matching reads one that a candidate added: the same rules that
 * `loadAddedRoles` applies to the stored row, so the fit does not change when it is saved.
 * Nothing is stored. `companyId` is 0 when the company is not on Rolish.
 */
export function matchableUnsaved(role: FeedRole, companyId: number): MatchableRole {
  const prepared = prepareRole(role);
  const fit = prepared.indiaFit;
  return {
    id: 0,
    companyId,
    title: role.title,
    department: role.department,
    employmentType: role.employmentType,
    engagement: prepared.engagement,
    contractMonths: prepared.contractMonths,
    descriptionText: role.descriptionText,
    contentHash: prepared.contentHash,
    postedAt: role.postedAt,
    pay: role.pay,
    indiaCities: [...new Set(prepared.placed.flatMap((place) => place.indiaCity ?? []))].sort(),
    isInIndia: fit === 'india' || fit === 'remote_india',
    isRemoteIndia: fit === 'remote_india',
    isRemoteUnclear: fit === 'remote_unclear',
    namedPlaces: prepared.placed.map((place) => place.name),
    placesAbroad: prepared.placed.flatMap((place) => (place.isIndia ? [] : [place.name])),
  };
}
