import { abroadOf } from './abroad';
import { areaIn, stateIn, townIn } from './india-places';
import type { IndiaFit } from './schema';

/**
 * Is a posting's location in India? Works from the posting's own words: a known Indian
 * city, the word "India", or the country code a feed supplied. Nothing is assumed: a
 * remote role that names no country is "remote_unclear", not India.
 */

/** One spelling per city, with the other names postings use for it. */
const CITIES: [string, string[]][] = [
  ['Bengaluru', ['bengaluru', 'bangalore']],
  ['Mumbai', ['navi mumbai', 'mumbai', 'bombay', 'thane']],
  [
    'Delhi NCR',
    ['delhi ncr', 'new delhi', 'delhi', 'gurgaon', 'gurugram', 'noida', 'ghaziabad', 'faridabad'],
  ],
  ['Hyderabad', ['hyderabad', 'secunderabad']],
  ['Pune', ['pune']],
  ['Chennai', ['chennai', 'madras']],
  ['Kolkata', ['kolkata', 'calcutta']],
  ['Ahmedabad', ['ahmedabad', 'gandhinagar']],
  ['Jaipur', ['jaipur']],
  ['Kochi', ['kochi', 'cochin']],
  ['Indore', ['indore']],
  ['Chandigarh', ['chandigarh', 'mohali']],
  ['Coimbatore', ['coimbatore']],
  ['Thiruvananthapuram', ['thiruvananthapuram', 'trivandrum']],
  ['Lucknow', ['lucknow']],
  ['Nagpur', ['nagpur']],
  ['Bhubaneswar', ['bhubaneswar']],
  ['Vadodara', ['vadodara', 'baroda']],
  ['Surat', ['surat']],
  ['Visakhapatnam', ['visakhapatnam', 'vizag']],
  ['Mysuru', ['mysuru', 'mysore']],
  ['Goa', ['goa', 'panaji']],
  ['Patna', ['patna']],
  ['Bhopal', ['bhopal']],
  ['Kanpur', ['kanpur']],
  ['Nashik', ['nashik', 'nasik']],
  ['Rajkot', ['rajkot']],
  ['Ludhiana', ['ludhiana']],
  ['Madurai', ['madurai']],
  ['Vijayawada', ['vijayawada']],
  ['Raipur', ['raipur']],
  ['Ranchi', ['ranchi']],
  ['Guwahati', ['guwahati']],
  ['Dehradun', ['dehradun']],
  ['Varanasi', ['varanasi']],
  ['Prayagraj', ['prayagraj', 'allahabad']],
  ['Agra', ['agra']],
  ['Meerut', ['meerut']],
  ['Jodhpur', ['jodhpur']],
  ['Udaipur', ['udaipur']],
  ['Amritsar', ['amritsar']],
  ['Jalandhar', ['jalandhar']],
  ['Jamshedpur', ['jamshedpur']],
  ['Mangaluru', ['mangaluru', 'mangalore']],
  ['Hubballi', ['hubballi', 'hubli']],
  ['Tiruchirappalli', ['tiruchirappalli', 'trichy']],
  ['Kozhikode', ['kozhikode', 'calicut']],
  ['Aurangabad', ['aurangabad', 'chhatrapati sambhajinagar']],
  ['Gwalior', ['gwalior']],
  ['Jabalpur', ['jabalpur']],
  ['Siliguri', ['siliguri']],
  ['Puducherry', ['puducherry', 'pondicherry']],
  ['Kolhapur', ['kolhapur']],
  ['Guntur', ['guntur']],
  ['Warangal', ['warangal']],
];

/** Every name an Indian city goes by: "bengaluru bangalore". */
export const indiaNamesOf = (city: string): string =>
  CITIES.find(([name]) => name === city)?.[1].join(' ') ?? '';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CITY_PATTERNS: [string, RegExp][] = CITIES.map(([city, names]) => [
  city,
  new RegExp(`(?<![a-z])(?:${names.map(escape).join('|')})(?![a-z])`, 'i'),
]);
const INDIA_WORD = /(?<![a-z])(?:india|bharat)(?![a-z])/i;
/** Words that say "remote" or name a region that includes India, and nothing more specific. */
const VAGUE =
  /remote|anywhere|worldwide|global|work from home|wfh|apac|asia(?:[\s-]pacific)?|distributed|multiple|various|flexible|hybrid|locations?/gi;

export const INDIA_CITIES = CITIES.map(([city]) => city);
/** Each name a city goes by, with its one spelling: "gurgaon" and "Delhi NCR". */
export const INDIA_NAMES: [name: string, city: string][] = CITIES.flatMap(([city, names]) =>
  names.map((name): [string, string] => [name, city]),
);

/** "Whitefield, New Hampshire" is not in Bengaluru. */
const isAbroad = (text: string) => abroadOf(text).countries.length > 0;

/**
 * The Indian city a piece of text names, in its one fixed spelling; null when none. An area is
 * read as its city, "Whitefield" as Bengaluru, and a smaller town as itself.
 */
export function indiaCityOf(text: string): string | null {
  for (const [city, pattern] of CITY_PATTERNS) if (pattern.test(text)) return city;
  const city = areaIn(text)?.city ?? townIn(text)?.name ?? null;
  return city && !isAbroad(text) ? city : null;
}

const isInState = (text: string) => stateIn(text) !== null && !isAbroad(text);

export interface PlacedLocation {
  /** As the posting wrote it. */
  name: string;
  indiaCity: string | null;
  isIndia: boolean;
}

export function placeLocation(name: string, countryCode: string | null = null): PlacedLocation {
  const indiaCity = indiaCityOf(name);
  const code = (countryCode ?? '').toUpperCase();
  // A feed's country code decides when present; a city name alone otherwise.
  const isIndia = code
    ? code === 'IN'
    : indiaCity !== null || INDIA_WORD.test(name) || isInState(name);
  return { name, indiaCity: isIndia ? indiaCity : null, isIndia };
}

/** True when the text names somewhere specific, beyond "remote" and broad regions. */
function namesAPlace(text: string): boolean {
  return /\p{L}{2,}/u.test(text.replace(VAGUE, ' '));
}

export function detectIndiaFit(input: {
  locations: string[];
  countryCode: string | null;
  isRemote: boolean | null;
}): { indiaFit: IndiaFit; locations: PlacedLocation[] } {
  const locations = input.locations.map((name) => placeLocation(name, input.countryCode));
  const code = (input.countryCode ?? '').toUpperCase();
  const saysRemote = input.isRemote ?? input.locations.some((name) => /\bremote\b/i.test(name));
  const inIndia = code === 'IN' || locations.some((place) => place.isIndia);

  let indiaFit: IndiaFit;
  if (inIndia) indiaFit = saysRemote ? 'remote_india' : 'india';
  else if (saysRemote && !code && !input.locations.some(namesAPlace)) indiaFit = 'remote_unclear';
  else indiaFit = 'elsewhere';
  return { indiaFit, locations };
}
