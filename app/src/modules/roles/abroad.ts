/**
 * Which country and city a posting outside India names. Employers write the same place in many
 * ways: "SG - Singapore", "US-WA-Bellevue, United States", "Remote - UK". Works from the words
 * alone and says nothing where they are not clear: "Georgia" is a country and a state.
 */

const CODES =
  'AE AR AT AU BD BE BG BH BR CA CH CL CN CO CR CY CZ DE DK EC EE EG ES ET FI FR GB GH GR GT HK HR HU ID IE IL IS IT JM JO JP KE KH KR KW KZ LB LK LT LU LV MA MM MT MU MX MY NG NL NO NP NZ OM PA PE PH PK PL PR PT PY QA RO RS RU RW SA SE SG SI SK SN SV TH TN TR TW TZ UA UG US UY UZ VE VN ZA'.split(
    ' ',
  );
/** Three letters where they are written, and the names and short forms used beside the usual one. */
const ALSO: Record<string, string> = {
  AE: 'uae|are|united arab emirates|dubai uae',
  AU: 'aus',
  BR: 'bra|brasil',
  CA: 'can',
  CH: 'che',
  CN: 'chn|mainland china',
  CR: 'cri',
  CZ: 'cze|czech republic|czechia',
  DE: 'deu|ger|deutschland',
  DK: 'dnk',
  ES: 'esp|españa',
  FR: 'fra',
  GB: 'gbr|uk|u.k.|united kingdom|great britain|england|scotland|wales|northern ireland',
  HK: 'hkg|hong kong|hong kong sar|hong kong sar china',
  HR: 'hrv',
  IE: 'irl|republic of ireland',
  IL: 'isr',
  IT: 'ita|italia',
  JP: 'jpn',
  KR: 'kor|korea|south korea|republic of korea',
  MX: 'mex|méxico',
  MY: 'mys',
  NL: 'nld|netherlands|the netherlands|holland',
  NZ: 'nzl',
  PH: 'phl|the philippines',
  PL: 'pol|polska',
  PT: 'prt',
  RU: 'russia',
  SA: 'ksa|sau',
  SE: 'swe',
  SG: 'sgp',
  TH: 'tha',
  TR: 'tur|turkey|türkiye|turkiye',
  TW: 'twn',
  US: 'usa|u.s.|u.s.a.|united states|united states of america',
  VN: 'vnm|vietnam|viet nam',
  ZA: 'zaf',
};
const SHORT: Record<string, string> = {
  AE: 'United Arab Emirates',
  CZ: 'Czech Republic',
  HK: 'Hong Kong',
  TR: 'Turkey',
  VN: 'Vietnam',
};

/** States and provinces, which name a country where no country is written. */
const STATES: Record<string, string> = {
  US: 'alabama:al alaska:ak arizona:az arkansas:ar california:ca colorado:co connecticut:ct delaware:de florida:fl georgia:ga hawaii:hi idaho:id illinois:il indiana:in iowa:ia kansas:ks kentucky:ky louisiana:la maine:me maryland:md massachusetts:ma michigan:mi minnesota:mn mississippi:ms missouri:mo montana:mt nebraska:ne nevada:nv new_hampshire:nh new_jersey:nj new_mexico:nm new_york_state:ny north_carolina:nc north_dakota:nd ohio:oh oklahoma:ok oregon:or pennsylvania:pa rhode_island:ri south_carolina:sc south_dakota:sd tennessee:tn texas:tx utah:ut vermont:vt virginia:va washington_state:wa west_virginia:wv wisconsin:wi wyoming:wy district_of_columbia:dc',
  CA: 'ontario:on quebec:qc québec:qc british_columbia:bc alberta:ab manitoba:mb saskatchewan:sk nova_scotia:ns new_brunswick:nb',
  AU: 'new_south_wales:nsw victoria:vic queensland:qld western_australia south_australia tasmania:tas',
};

/** Cities often written without their country, with the other names each goes by. */
const CITIES: Record<string, string> = {
  US: 'New York=new york city=nyc=manhattan=brooklyn;San Francisco=sf=san francisco bay area=bay area;Washington, DC=washington=washington dc=washington d.c.=washington d.c;Los Angeles=la;Seattle;Austin;Boston;Chicago;Denver;Dallas;Atlanta;Houston;Miami;Philadelphia;Phoenix;Portland;Raleigh;San Diego;San Jose;San Mateo;Santa Clara;Mountain View;Palo Alto;Menlo Park;Sunnyvale;Redwood City;Oakland;Bellevue;Irvine;Charlotte;Nashville;Tampa;Minneapolis;Detroit;Salt Lake City;Las Vegas;Pittsburgh;Columbus;Baltimore;San Antonio;Boulder;Cupertino;Foster City;South San Francisco;Santa Monica;Culver City;Jersey City;Orlando;St. Louis=st louis=saint louis;Kansas City;Indianapolis;Lehi;Arlington;Reston;McLean;Plano;Scottsdale;Tempe',
  GB: 'London=city of london corporation=city of london=greater london;Manchester;Edinburgh;Bristol;Leeds;Belfast;Glasgow;Oxford;Reading',
  IE: 'Dublin;Cork;Galway;Limerick',
  DE: 'Munich=münchen=muenchen;Berlin;Frankfurt=frankfurt am main;Hamburg;Cologne=köln;Düsseldorf=dusseldorf;Stuttgart',
  FR: 'Paris=ville de paris;Lyon;Toulouse',
  ES: 'Madrid;Barcelona;Valencia;Málaga=malaga',
  NL: 'Amsterdam;Rotterdam;Utrecht;Eindhoven;The Hague',
  IT: 'Milan=milano;Rome=roma',
  CH: 'Zurich=zürich;Geneva;Basel;Lausanne',
  SE: 'Stockholm;Gothenburg;Malmö',
  DK: 'Copenhagen;Aarhus',
  NO: 'Oslo',
  FI: 'Helsinki',
  PL: 'Warsaw=warszawa;Kraków=krakow;Wrocław=wroclaw;Gdańsk=gdansk',
  CZ: 'Prague=praha;Brno',
  AT: 'Vienna=wien',
  BE: 'Brussels',
  PT: 'Lisbon=lisboa;Porto',
  HU: 'Budapest',
  RO: 'Bucharest;Cluj-Napoca=cluj',
  GR: 'Athens',
  RS: 'Belgrade',
  BG: 'Sofia',
  UA: 'Kyiv=kiev',
  TR: 'Istanbul',
  IL: 'Tel Aviv=tel aviv-yafo=tel-aviv=tel aviv-yafo municipality',
  AE: 'Dubai;Abu Dhabi',
  SA: 'Riyadh;Jeddah',
  QA: 'Doha',
  EG: 'Cairo',
  KE: 'Nairobi',
  NG: 'Lagos',
  ZA: 'Johannesburg;Cape Town',
  JP: 'Tokyo;Osaka;Kyoto',
  KR: 'Seoul',
  CN: 'Shanghai;Beijing;Shenzhen;Guangzhou;Hangzhou',
  TW: 'Taipei',
  MY: 'Kuala Lumpur;Penang',
  TH: 'Bangkok',
  PH: 'Manila=metro manila;Taguig;Makati',
  ID: 'Jakarta',
  VN: 'Ho Chi Minh City;Hanoi',
  AU: 'Sydney;Melbourne;Brisbane;Perth;Canberra;Adelaide',
  NZ: 'Auckland;Wellington',
  CA: 'Toronto;Vancouver;Montreal=montréal;Ottawa;Calgary;Waterloo',
  MX: 'Mexico City=ciudad de méxico=cdmx;Guadalajara;Monterrey',
  BR: 'São Paulo=sao paulo;Rio de Janeiro',
  AR: 'Buenos Aires',
  CO: 'Bogotá=bogota;Medellín=medellin',
  CL: 'Santiago',
};

const usual = new Intl.DisplayNames(['en'], { type: 'region' });
export const nameOf = (code: string) => SHORT[code] ?? usual.of(code) ?? code;
export const COUNTRY_NAMES = CODES.map(nameOf);

export const COUNTRY = new Map<string, string>();
for (const code of CODES) {
  for (const each of [nameOf(code).toLowerCase(), ...(ALSO[code]?.split('|') ?? [])])
    COUNTRY.set(each, code);
}
export const STATE = new Map<string, string>();
for (const [code, all] of Object.entries(STATES)) {
  for (const each of all.split(' ')) {
    const [name = '', short] = each.split(':');
    STATE.set(name.replaceAll('_', ' '), code);
    if (short) STATE.set(short, code);
  }
}
export const CITY = new Map<string, { name: string; code: string }>();
for (const [code, all] of Object.entries(CITIES)) {
  for (const each of all.split(';')) {
    const [name = '', ...others] = each.split('=');
    for (const one of [name, ...others]) CITY.set(one.toLowerCase(), { name, code });
  }
}

/** Every name a country or a city goes by: "usa u.s." for the United States. */
export function abroadNamesOf(place: string): string {
  const code = COUNTRY.get(place.toLowerCase());
  if (code) return [...COUNTRY].flatMap(([name, own]) => (own === code ? name : [])).join(' ');
  const city = place.replace(/, [^,]+$/, '');
  return [...CITY].flatMap(([name, own]) => (own.name === city ? name : [])).join(' ');
}

const REMOTE = /(?<![a-z])(?:remote|anywhere|work from home|wfh|home[- ]based|virtual)(?![a-z])/i;
/** Words that say how or roughly where, and never name a city. */
const NOT_A_CITY =
  /^(?:n\/?a|amer|emea|apac|latam|dach|nordics|europe|asia|global|worldwide|distributed|multiple|various|flexible|hybrid|on-?site|office|hq|headquarters|field|region|central|(?:mid|north|south|east|west|midwest|northeast|northwest|southeast|southwest)?(?:ern)?(?: coast)?|mid-?atlantic|update location|other|tbd|privy|national|premium|fins only|futuresite|locations?|all|any|city|state)$/i;

export interface Abroad {
  /** More than one where the posting names several: "US / Canada". */
  countries: string[];
  /** As usually spelled, each with its country: "Bellevue, United States". */
  cities: string[];
}

const GEORGIA = 'georgia';
const isShort = (part: string) => /^[A-Z]{2}$/.test(part);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Names long enough to be looked for inside other words: "Tokyo Japan", "Western US". */
const within = (names: Iterable<string>, more = '') =>
  new RegExp(
    `(?<!\\p{L})(?:${[...names]
      .filter((name) => name.length >= 4 && name !== GEORGIA)
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|')}${more})(?!\\p{L})`,
    'giu',
  );
const COUNTRY_WITHIN = within(COUNTRY.keys());
const CITY_WITHIN = within(CITY.keys());

/** What stands between two separators. "US-WA-Bellevue" has a dash between all its parts. */
function partsOf(text: string): string[] {
  const isCoded = /^[A-Z]{2,3}-\S/.test(text);
  return text
    .replace(/washington,?\s*d\.?\s?c\.?(?![a-z])/gi, 'Washington DC')
    .replace(new RegExp(REMOTE.source, 'gi'), ' - ')
    .split(isCoded ? /[,;/|()•]|[-–—]/ : /[,;/|()•]|\s[-–—]+|[-–—]+\s|\s(?:or|and)\s|^-|-$/i)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function countriesOf(text: string, parts: string[]): Set<string> {
  const low = parts.map((part) => part.toLowerCase());
  const named = parts.flatMap((part, index) =>
    part === 'US' ? part : (COUNTRY.get(low[index]!) ?? []),
  );
  if (named.length > 0) return new Set(named);
  const [first = '', last = ''] = [parts[0], parts.at(-1)];
  if (parts.length > 1 && CODES.includes(first)) return new Set([first]);

  const known = low.flatMap((part) => CITY.get(part) ?? []);
  // "Munich, DE" is Germany and "Toronto, CA" Canada, though both are also states.
  if (isShort(last) && known.some(({ code }) => code === last)) return new Set([last]);
  const state = parts.findIndex(
    (part, index) =>
      STATE.has(low[index]!) &&
      low[index] !== GEORGIA &&
      // Short forms only in capitals and after another word: "OR", not "or".
      (part.length > 3 || (part === part.toUpperCase() && index > 0)),
  );
  if (state >= 0) return new Set([STATE.get(low[state]!)!]);
  if (parts.length > 1 && CODES.includes(last)) return new Set([last]);
  if (known.length > 0) return new Set(known.map(({ code }) => code));

  const inside = (text.match(COUNTRY_WITHIN) ?? []).map((name) => COUNTRY.get(name.toLowerCase())!);
  if (/(?<!\p{L})USA?(?!\p{L})/u.test(text)) inside.push('US');
  if (/(?<!\p{L})UK(?!\p{L})/u.test(text)) inside.push('GB');
  if (inside.length > 0) return new Set(inside);
  return new Set((text.match(CITY_WITHIN) ?? []).map((name) => CITY.get(name.toLowerCase())!.code));
}

export function abroadOf(written: string): Abroad {
  const text = written.trim();
  const parts = partsOf(text);
  const codes = countriesOf(text, parts);
  const countries = [...codes].map(nameOf);
  // Somebody remote is not asked to be in a city.
  if (codes.size === 0 || REMOTE.test(text)) return { countries, cities: [] };

  const known = [...parts, ...(text.match(CITY_WITHIN) ?? [])]
    .flatMap((part) => CITY.get(part.toLowerCase()) ?? [])
    .filter(({ name, code }) => codes.has(code) && name !== nameOf(code));
  if (known.length > 0) {
    return {
      countries,
      cities: [...new Set(known.map(({ name, code }) => `${name}, ${nameOf(code)}`))],
    };
  }
  if (codes.size > 1) return { countries, cities: [] };
  // A city that is not on the list, as written.
  const other = parts.find((part, index) => {
    const low = part.toLowerCase();
    return (
      !COUNTRY.has(low) &&
      !STATE.has(low) &&
      !NOT_A_CITY.test(part) &&
      !(index === 0 && codes.has(part)) &&
      !(part.length <= 3 && part === part.toUpperCase()) &&
      /^\p{L}[\p{L}\p{M}.'’ -]{2,30}$/u.test(part) &&
      // Words around a country or a region: "Western US", "Singapore Office".
      !(part.match(COUNTRY_WITHIN) ?? /(?<!\p{L})(?:USA?|UK)(?!\p{L})/u.exec(part))
    );
  });
  return { countries, cities: other ? [`${other}, ${countries[0]}`] : [] };
}
