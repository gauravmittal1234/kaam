import { currencyOfCountry, HOME_CURRENCY } from '@/lib/currencies';
import { abroadOf, CITY, COUNTRY, COUNTRY_NAMES, nameOf } from './abroad';
import {
  areaNamed,
  INDIA_AREAS,
  INDIA_STATES,
  INDIA_TOWNS,
  stateIn,
  stateNamed,
  townNamed,
} from './india-places';
import { INDIA_CITIES, INDIA_NAMES, placeLocation } from './location';
import { nearestPlace } from './place';

/**
 * Where a company says its own role is. A place that is not known is asked about before the role
 * is posted: read as nowhere, it would be shown to nobody. Words only, safe in the browser.
 */

export const MAX_ROLE_PLACES = 5;

export interface RolePlace {
  /** With what tells it from others: "Whitefield, Bengaluru", "Dubai, United Arab Emirates". */
  name: string;
  /** Two letters: "IN", "AE". */
  country: string;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
const capital = (text: string) =>
  text === text.toLowerCase()
    ? text.replace(/(^|[\s,(-])\p{L}/gu, (letter) => letter.toUpperCase())
    : text;
const INDIA = /^(?:(?:all |anywhere in |across |pan[- ]?)?india|bharat)$/i;
const NO_PLACE =
  /^(?:remote|work from home|wfh|home|anywhere|worldwide|global|multiple(?: locations)?|various|any|flexible)$/i;
/** Old and short names of the big cities. "Gurugram" and "Noida" say more than the city does. */
const RENAMED = new Set(
  'bangalore bombay madras calcutta cochin trivandrum baroda vizag mysore nasik allahabad mangalore hubli trichy calicut pondicherry'.split(
    ' ',
  ),
);
const CITY_OF = new Map(INDIA_NAMES);
const CODE_OF = new Map(COUNTRY_NAMES.map((name) => [name, COUNTRY.get(name.toLowerCase()) ?? '']));

/** Null: not known, or more than one place at once. */
export function readRolePlace(typed: string): RolePlace | null {
  const text = tidy(typed);
  const low = text.toLowerCase();
  if (!text || NO_PLACE.test(text)) return null;
  if (INDIA.test(text)) return { name: 'India', country: 'IN' };
  if (RENAMED.has(low)) return { name: CITY_OF.get(low) ?? capital(text), country: 'IN' };
  const area = areaNamed(text);
  if (area) return { name: `${area.name}, ${area.city}`, country: 'IN' };
  const town = townNamed(text);
  if (town) return { name: `${town.name}, ${town.state}`, country: 'IN' };
  const state = stateNamed(text);
  if (state && !CITY_OF.has(low)) return { name: state, country: 'IN' };

  const { countries } = abroadOf(text);
  if (placeLocation(text).isIndia) {
    return countries.length === 0 ? { name: capital(text), country: 'IN' } : null;
  }
  const [country, other] = countries;
  const code = country && !other ? CODE_OF.get(country) : undefined;
  if (!code || !country) return null;
  const city = CITY.get(low);
  if (city) return { name: withCountry(city.name, city.code), country: city.code };
  return { name: COUNTRY.has(low.replace(/^the /, '')) ? country : capital(text), country: code };
}

/** What pay is usually said in at a place. Rupees where we do not know. */
export const currencyAt = (place: string): string =>
  currencyOfCountry(readRolePlace(place)?.country ?? 'IN') ?? HOME_CURRENCY;

const withCountry = (city: string, code: string) =>
  city === nameOf(code) ? city : `${city}, ${nameOf(code)}`;

/** Everything the box offers, the likeliest first, each with the names it is found by. */
const OFFERS: { name: string; words: string }[] = [
  ...INDIA_CITIES.map((name) => ({
    name,
    words: INDIA_NAMES.filter(([, city]) => city === name)
      .map(([other]) => other)
      .join(' '),
  })),
  { name: 'India', words: '' },
  ...INDIA_NAMES.filter(([name]) => /^(?:gurugram|noida|thane|navi mumbai|mohali)$/.test(name)).map(
    ([name]) => ({ name: capital(name), words: '' }),
  ),
  ...INDIA_TOWNS.map(({ name, state }) => ({ name: `${name}, ${state}`, words: '' })),
  ...INDIA_AREAS.map(({ name, city }) => ({ name: `${name}, ${city}`, words: '' })),
  ...INDIA_STATES.map((name) => ({ name, words: '' })),
  ...COUNTRY_NAMES.map((name) => ({
    name,
    words: [...COUNTRY].flatMap(([other, code]) => (nameOf(code) === name ? other : [])).join(' '),
  })),
  ...[...new Map([...CITY.values()].map((city) => [withCountry(city.name, city.code), city]))].map(
    ([name, { name: city, code }]) => ({
      name,
      words: [...CITY]
        .flatMap(([other, is]) => (is.name === city && is.code === code ? other : []))
        .join(' '),
    }),
  ),
].map(({ name, words }) => ({ name, words: `${name} ${words}`.toLowerCase() }));

const MOST_OFFERED = 6;
export function rolePlacesLike(typed: string): string[] {
  const wanted = typed
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (wanted.join('').length < 2) return [];
  const like = OFFERS.filter(({ words }) => {
    const all = words.split(/[\s,(-]+/);
    return wanted.every((part) => all.some((word) => word.startsWith(part)));
  });
  const [first = ''] = wanted;
  const starts = like.filter(({ words }) => words.startsWith(first));
  return [...new Set([...starts, ...like].map(({ name }) => name))].slice(0, MOST_OFFERED);
}

/** What to say of a place that cannot be posted. Null: nothing is wrong with it. */
export function rolePlaceProblem(typed: string, isRemote: boolean): string | null {
  const text = tidy(typed);
  if (text.length < 2) {
    return isRemote
      ? 'Name the country people can work from, for example India.'
      : 'Say where the role is based, for example Bengaluru.';
  }
  if (readRolePlace(text)) return null;
  if (NO_PLACE.test(text)) {
    return isRemote
      ? 'Name the country people can work from, for example India.'
      : /remote|home|wfh/i.test(text)
        ? 'For work from home, choose remote. Then name the country.'
        : 'Name each place on its own.';
  }
  const parts = text.split(/\s*(?:[,;/|]|\s(?:and|or)\s)\s*/i);
  if (parts.length > 1 && parts.every((part) => readRolePlace(part))) {
    return `“${text}” is more than one place. Add each on its own.`;
  }
  const near = nearestPlace(text);
  return near
    ? `We do not know “${text}”. Did you mean ${near}?`
    : `We do not know “${text}”. Add its state or country, for example “${parts[0]}, ${
        stateIn(text) ?? 'Tamil Nadu'
      }”.`;
}
