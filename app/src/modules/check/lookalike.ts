import { domainToUnicode } from 'node:url';
import { registrableDomain } from '@/modules/hiring';

/**
 * Whether a domain could be mistaken for a company's own. It says how the two are alike and
 * nothing about who owns it: a company may have more than one.
 */
export type Likeness = 'ending' | 'words' | 'letters' | 'inside';

/** Words put round a company's name to make a new domain. */
const ADDED =
  'careers?|jobs?|hr|hiring|recruit(?:ment|ers?|ing)?|hire|talent|india|team|offers?|work|interviews?|corp|inc|ltd|pvt|official|online|apply|join|portal|onboarding|mail';
const AROUND = new RegExp(`^(?:${ADDED})-?|-?(?:${ADDED})$`);
/** A shorter name is too often part of another word. */
const MIN_NAME = 4;

/** Letters of other alphabets, and figures, that read as Latin ones. */
const TWINS: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  х: 'x',
  у: 'y',
  і: 'i',
  ѕ: 's',
  ο: 'o',
  α: 'a',
  ı: 'i',
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '5': 's',
};
const looks = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/./gu, (letter) => TWINS[letter] ?? letter)
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    // "l" and "i" pass for each other in many typefaces.
    .replace(/i/g, 'l');

/** One letter added, left out or changed, or two that changed places. */
function isOneSlipAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const [restA, restB] = [a.slice(start), b.slice(start)];
  if (a.length !== b.length)
    return a.length > b.length ? restA.slice(1) === restB : restB.slice(1) === restA;
  return (
    restA.slice(1) === restB.slice(1) ||
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  );
}

const nameOf = (base: string) => base.split('.')[0] as string;

function bare(name: string): string {
  let rest = name;
  for (let next = rest.replace(AROUND, ''); next !== rest && next; next = rest.replace(AROUND, ''))
    rest = next;
  return rest;
}

/** `host` is not the company's own domain: the caller has checked that. */
export function likeness(host: string, own: string): Likeness | null {
  const base = registrableDomain(host);
  const ownBase = registrableDomain(own);
  if (!base || !ownBase || base === ownBase) return null;
  const [name, ownName] = [domainToUnicode(nameOf(base)) || nameOf(base), nameOf(ownBase)];
  if (ownName.length < MIN_NAME) return null;
  if (name === ownName) return 'ending';
  if (name.startsWith(`${ownName}-`) || name.endsWith(`-${ownName}`) || bare(name) === ownName)
    return 'words';
  if (looks(name) === looks(ownName) || (ownName.length >= 6 && isOneSlipAway(name, ownName)))
    return 'letters';
  // okta.com.apply-now.example: what stands before the end is up to whoever owns the end.
  const before = host.slice(0, -base.length - 1).split('.');
  return before.includes(ownName) ? 'inside' : null;
}
