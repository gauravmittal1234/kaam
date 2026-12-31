import { remember } from '@/lib/remember';
import { abroadOf, CITY, COUNTRY, COUNTRY_NAMES, nameOf, STATE } from './abroad';
import { stateIn, townIn } from './india-places';
import { INDIA_CITIES, INDIA_NAMES, indiaCityOf } from './location';

/**
 * A place somebody asks for, in one spelling: an Indian city, or a city or country abroad that
 * postings are read for. Safe in the browser: words only.
 */

export interface KnownPlace {
  /** As it is kept and shown: "Bengaluru", "London", "United Kingdom". */
  name: string;
  /** Null: an Indian city. */
  abroad: null | {
    kind: 'city' | 'country';
    country: string;
    /** As `abroadOf` names it: "London, United Kingdom", or the country. */
    as: string;
  };
}

const countryPlace = (code: string): KnownPlace => {
  const name = nameOf(code);
  return { name, abroad: { kind: 'country', country: name, as: name } };
};
const cityPlace = (name: string, code: string): KnownPlace =>
  name === nameOf(code)
    ? countryPlace(code)
    : { name, abroad: { kind: 'city', country: nameOf(code), as: `${name}, ${nameOf(code)}` } };

function read(typed: string): KnownPlace | null {
  const [first = '', ...rest] = typed
    .toLowerCase()
    .replace(/washington,\s*d\.?\s?c\.?/, 'washington dc')
    .split(/[,()]/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const codes = rest.flatMap((part) => COUNTRY.get(part) ?? STATE.get(part) ?? []);
  if (codes.length === 0) {
    const india = indiaCityOf(typed);
    if (india) return { name: india, abroad: null };
  }
  // What follows the name must agree with it: "London, Ontario" is not the London we know.
  if (rest.length > 0 && codes.length === 0) return null;
  const city = CITY.get(first);
  if (city) {
    return codes.length === 0 || codes.includes(city.code) ? cityPlace(city.name, city.code) : null;
  }
  const country = rest.length === 0 ? COUNTRY.get(first.replace(/^the /, '')) : undefined;
  return country ? countryPlace(country) : null;
}

/** The place some words name. Null: none we know. */
export const knownPlace: (text: string) => KnownPlace | null = remember(read, 5000);

const isBig = ({ name, abroad }: KnownPlace) =>
  abroad !== null || (INDIA_CITIES as readonly string[]).includes(name);

/**
 * Where somebody lives, said so that many others live there too: a big city, else the state or
 * the country. Never as they typed it, which may be an address. Null: not known.
 */
export function broadPlace(typed: string): string | null {
  const known = knownPlace(typed);
  if (known && isBig(known)) return known.name;
  const { countries, cities } = abroadOf(typed);
  const [country, another] = countries;
  if (!country) return townIn(typed)?.state ?? stateIn(typed) ?? null;
  if (another) return null;
  return cities.flatMap((city) => knownPlace(city)?.name ?? [])[0] ?? country;
}
/** One of the names above, exactly: a choice in an address, and nothing somebody typed. */
export const isBroadPlace = (name: string): boolean => broadPlace(name) === name;

const IN_INDIA = new Set([
  ...INDIA_NAMES.map(([name]) => name),
  ...INDIA_CITIES.map((city) => city.toLowerCase()),
]);
/** The same for words that are the name of a place and nothing else: not "sales manager pune". */
export function placeNamed(text: string): KnownPlace | null {
  const place = knownPlace(text);
  return place && (place.abroad || IN_INDIA.has(text.trim().toLowerCase())) ? place : null;
}

/** Each place once, in its one spelling. One we do not know stays as it was written. */
export const tidyPlaces = (places: string[]): string[] => {
  const seen = new Set<string>();
  return places
    .map((place) => knownPlace(place)?.name ?? place.trim())
    .filter((place) => !seen.has(place.toLowerCase()) && seen.add(place.toLowerCase()));
};

export interface PlaceOffer {
  name: string;
  /** What tells it from others: its country, or the name that was typed. */
  note: string | null;
}

/** Every name with what it stands for: Indian cities first, then countries, then cities abroad. */
const NAMES: { name: string; offer: PlaceOffer }[] = [
  ...INDIA_CITIES.map((city) => ({ name: city.toLowerCase(), offer: { name: city, note: null } })),
  ...INDIA_NAMES.filter(([name, city]) => name !== city.toLowerCase()).map(([name, city]) => ({
    name,
    offer: { name: city, note: name.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()) },
  })),
  ...COUNTRY_NAMES.map((name) => ({ name: name.toLowerCase(), offer: { name, note: null } })),
  ...[...COUNTRY]
    .filter(([name, code]) => name.length > 3 && name !== nameOf(code).toLowerCase())
    .concat(['uk', 'uae', 'usa'].flatMap((name) => [[name, COUNTRY.get(name) ?? '']]))
    .map(([name, code]) => ({ name, offer: { name: nameOf(code), note: null } })),
  ...[...CITY].map(([name, city]) => ({
    name,
    offer: {
      name: city.name,
      note: city.name === nameOf(city.code) ? null : nameOf(city.code),
    },
  })),
];

const once = (offers: PlaceOffer[]): PlaceOffer[] =>
  offers.filter((offer, index) => offers.findIndex(({ name }) => name === offer.name) === index);

/** The places a few letters may mean. */
export function placesLike(typed: string, most = 6): PlaceOffer[] {
  const wanted = typed.trim().toLowerCase().replace(/\s+/g, ' ');
  if (wanted.length < 2) return [];
  const exact = NAMES.filter(({ name }) => name === wanted);
  const starts = NAMES.filter(({ name }) => name.startsWith(wanted));
  const inside = NAMES.filter(({ name }) => name.includes(` ${wanted}`));
  return once([...exact, ...starts, ...inside].map(({ offer }) => offer)).slice(0, most);
}

/** Letters to change to get from one word to the other, counted up to `most`. */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(
        Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)),
      );
    }
    row = next;
  }
  return row[b.length]!;
}

/** The place a misspelt one is nearest to. */
export function nearestPlace(typed: string): string | null {
  const wanted = typed.trim().toLowerCase();
  if (wanted.length < 4) return null;
  const most = wanted.length < 7 ? 1 : 2;
  let best: { name: string; by: number } | null = null;
  for (const { name, offer } of NAMES) {
    const by = apart(wanted, name, most);
    if (by <= most && (!best || by < best.by)) best = { name: offer.name, by };
  }
  return best?.name ?? null;
}

const REMOTE = /^(?:remote|work from home|wfh|home|anywhere|worldwide)$/i;

/** What to say of a place we do not know. */
export function unknownPlace(typed: string): string {
  const place = typed.trim();
  if (/^(?:india|bharat|all india|anywhere in india)$/i.test(place))
    return 'Name a city in India, or choose remote.';
  if (REMOTE.test(place)) return 'For work from home, choose remote instead.';
  const near = nearestPlace(place);
  return near
    ? `We do not know “${place}”. Did you mean ${near}?`
    : `We do not know “${place}” yet. Try a larger city near it, or a country.`;
}

/** What a box for places takes, offers and says. */
export const PLACE_WORDS = {
  read: (typed: string) => knownPlace(typed)?.name ?? null,
  offer: (typed: string): PlaceOffer[] => {
    const like = placesLike(typed);
    const near = like.length > 0 ? null : nearestPlace(typed);
    return near ? [{ name: near, note: null }] : like;
  },
  unknown: unknownPlace,
};
