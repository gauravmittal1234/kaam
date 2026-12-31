import { knownPlace } from '@/modules/roles';
import type { Preferences } from '@/modules/profile';
import { MOST_CITIES, MOST_ROLES, MOST_YEARS, type Asked } from './address';

const listOf = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

export function readAsked(raw: Record<string, string | string[] | undefined>): Asked {
  const roles = [
    ...new Set(
      listOf(raw.role)
        .map((role) =>
          role
            .replace(/[\s\u0000-\u001f\u007f]+/g, ' ')
            .trim()
            .slice(0, 80),
        )
        .filter((role) => role.length >= 2),
    ),
  ].slice(0, MOST_ROLES);
  const cities = [
    ...new Set(listOf(raw.city).flatMap((city) => knownPlace(city.slice(0, 80))?.name ?? [])),
  ].slice(0, MOST_CITIES);
  const remote = listOf(raw.remote)[0];
  const years = Number(listOf(raw.years)[0] || NaN);
  return {
    roles: roles.length > 0 ? roles : null,
    // Remote alone is a place as well: then no city is asked for.
    cities: cities.length > 0 || remote === 'only' ? cities : null,
    isRemote: remote === 'only' || remote === 'yes' ? true : remote === 'no' ? false : null,
    years: Number.isInteger(years) && years >= 0 && years <= MOST_YEARS ? years : null,
    isWide: listOf(raw.levels)[0] === 'wide',
  };
}

/** Their preferences with what was asked in the place of their own. */
export function withAsked(own: Preferences, asked: Asked): Preferences {
  return {
    ...own,
    roleTitles: asked.roles ?? own.roleTitles,
    locations: asked.cities ?? own.locations,
    isOpenToRemote: asked.isRemote ?? own.isOpenToRemote,
  };
}
