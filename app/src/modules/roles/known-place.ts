import { abroadOf, CITY } from './abroad';
import { stateIn, townIn } from './india-places';
import { INDIA_CITIES, indiaCityOf } from './location';

/**
 * Where somebody says they live, said so that many others live there too: a big city, else the
 * state or the country. Never as they typed it, which may be an address. Null: not known.
 */
export function knownPlaceOf(typed: string): string | null {
  const city = indiaCityOf(typed);
  if (city && (INDIA_CITIES as readonly string[]).includes(city)) return city;
  const { countries, cities } = abroadOf(typed);
  if (countries.length === 0) return townIn(typed)?.state ?? stateIn(typed) ?? null;
  const [country, another] = countries;
  if (!country || another) return null;
  const big = cities.find((name) => CITY.has(name.slice(0, name.lastIndexOf(',')).toLowerCase()));
  return big ?? country;
}

/** One of the names above, exactly: a choice in an address, and nothing somebody typed. */
export const isKnownPlace = (name: string): boolean => knownPlaceOf(name) === name;
