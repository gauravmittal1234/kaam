import { companyKey } from '@/lib/company-name';
import { domainAndParents, isPersonalOrDisposable, registrableDomain } from '@/modules/hiring';

/**
 * Whom a person who chose to be found is still hidden from: the company they work at now, and
 * every company they blocked. Where there is doubt they are hidden. To be left out of one search
 * costs them little; to be seen by their own employer can cost them their job.
 */

export interface LookingCompany {
  id: number;
  name: string;
  /** Its mail domain and its website, whichever are known. */
  domains: string[];
}
export interface HidingPerson {
  /** The address they sign in with. Often their employer's. */
  email: string;
  /** Employers of the jobs they hold now, as they wrote them. */
  employers: string[];
  blocked: { companyId: number | null; name: string; domain: string | null }[];
}

/** Words that say what sort of firm it is, not which. "Tidewater Technologies India" is Tidewater. */
const PLAIN = new Set(
  'the and of india indian global international group holdings technologies technology tech labs lab software solutions services systems digital consulting co company corp online internet pvt private ltd limited inc llp llc'.split(
    ' ',
  ),
);
/** One short word alone proves nothing: "Go" is in too many names. */
const SHORTEST = 3;
/** A word this long is a name wherever it stands: "Lantern Labs (acquired by Tidewater)". */
const LONG = 5;

const wordsOf = (name: string): string[] => companyKey(name)?.split(' ') ?? [];
const tellingWords = (name: string): string[] => {
  const words = wordsOf(name);
  const telling = words.filter((word) => !PLAIN.has(word));
  return telling.length > 0 ? telling : words;
};

const holdsAt = (long: string[], short: string[], at: number) =>
  short.every((word, index) => long[at + index] === word);

/**
 * Could these two names be one company? Looser on purpose than `isSameCompanyName`, which decides
 * who may be told something: this one only ever hides.
 */
export function mayBeSameCompany(a: string, b: string): boolean {
  const [one, two] = [tellingWords(a), tellingWords(b)];
  if (one.length === 0 || two.length === 0) return false;
  const [joinedOne, joinedTwo] = [one.join(''), two.join('')];
  if (joinedOne === joinedTwo) return true;
  const [short, long] = one.length <= two.length ? [one, two] : [two, one];
  const length = short.join('').length;
  return (
    (length >= SHORTEST && holdsAt(long, short, 0)) ||
    (length >= LONG && long.some((_, at) => holdsAt(long, short, at))) ||
    // "Tidewater, payments" and "Tidewater Pay".
    (one[0] === two[0] && (one[0] as string).length >= LONG)
  );
}

/** The site a name or an address stands for: "https://www.tidewater.example/jobs" too. */
export function domainIn(text: string): string | null {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/[/?#:].*$/, '')
    .replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? registrableDomain(host) : null;
}

/** "tidewater" of "mail.tidewater.co.in": what a domain calls the company. */
const nameInDomain = (domain: string) => registrableDomain(domain)?.split('.')[0] ?? null;

const sharesDomain = (domain: string, company: LookingCompany) => {
  const own = new Set(company.domains.map((each) => registrableDomain(each) ?? each));
  return domainAndParents(domain).some((name) => own.has(name));
};

/** A name as somebody typed it, which can also be an address, against one company. */
function isNamed(typed: string, company: LookingCompany): boolean {
  if (mayBeSameCompany(typed, company.name)) return true;
  const domain = domainIn(typed);
  if (domain && sharesDomain(domain, company)) return true;
  const joined = tellingWords(typed).join('');
  return company.domains.some((each) => {
    const name = nameInDomain(each)?.replace(/-/g, '');
    return name !== undefined && name.length >= SHORTEST && name === joined;
  });
}

export function isHiddenFrom(person: HidingPerson, company: LookingCompany): boolean {
  const mail = person.email.slice(person.email.lastIndexOf('@') + 1).toLowerCase();
  if (!isPersonalOrDisposable(mail) && sharesDomain(mail, company)) return true;
  if (person.employers.some((employer) => isNamed(employer, company))) return true;
  return person.blocked.some(
    (block) =>
      block.companyId === company.id ||
      isNamed(block.name, company) ||
      (block.domain !== null && sharesDomain(block.domain, company)),
  );
}
