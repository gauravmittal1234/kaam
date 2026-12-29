import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { EmailFinderError, type FinderDepartment, type FoundPerson } from '@/ports/email-finder';
import { getPorts } from '@/ports/registry';
import { emailSchema, personNameSchema } from './address';
import {
  deleteOldPeople,
  loadCompanyPeople,
  loadLookup,
  loadPeopleOfCompanies,
  loadPersonByName,
  saveLookup,
  type CompanyPerson,
  type PersonToStore,
} from './company-people-queries';
import {
  chooseFounders,
  chooseHiringManagers,
  chooseRecruiters,
  lookupsFor,
  readRole,
  typesToFind,
  type Choice,
  type FoundType,
} from './finder-rules';
import { findDoNotContact, inTransaction, lockKey } from './queries';
import { isCareersAddress, onDomain } from './recipients';
import type { SizeTier } from './schema';

/**
 * People at a company, found by the email finder and shared by every candidate. A search
 * costs money, so each department of a company is searched at most once in 60 days, and a
 * search that found nobody is not repeated for 14.
 */

export const PEOPLE_FRESH_DAYS = 60;
export const NOBODY_FRESH_DAYS = 14;
/** Deleted after this, unless a pitch uses them. */
export const PEOPLE_KEPT_DAYS = 90;
/** One credit's worth, and the most the free plan gives. */
const PEOPLE_PER_SEARCH = 10;
const MAX_POSITION_CHARS = 120;

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

export interface CompanyRef {
  id: number;
  websiteDomain: string | null;
}

export type DepartmentStatus = 'found' | 'nobody' | 'off' | 'limit_reached' | 'unavailable';

export interface DepartmentPeople {
  status: DepartmentStatus;
  /** With "limit_reached" and "unavailable": what an earlier search found, if anything. */
  people: CompanyPerson[];
}

export const isFinderOn = () => getConfig().adapters.emailFinder !== 'off';

/** What may be stored of a found person, or null. An address off the company's domain is not theirs. */
async function storable(person: FoundPerson, domain: string): Promise<PersonToStore | null> {
  const email = emailSchema.safeParse(person.email);
  const name = personNameSchema.safeParse(person.fullName.replace(/\s+/g, ' '));
  const position = person.position.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (!email.success || !name.success || !position || position.length > MAX_POSITION_CHARS) {
    return null;
  }
  if (!onDomain(email.data, domain) || isCareersAddress(email.data)) return null;
  if (await findDoNotContact(email.data)) return null;
  return {
    fullName: name.data,
    position,
    email: email.data,
    provenance: person.provenance,
    sourceUrl: person.sourceUrl,
    isVerified: person.isVerified,
    confidence: person.confidence,
  };
}

/**
 * The people of one department of a company: the stored ones while they are recent, or a new
 * search. One search per company and department at a time. Never throws for the finder's sake.
 *
 * A database connection is held during a search, so call this from a background job.
 */
export async function peopleInDepartment(
  company: CompanyRef,
  department: FinderDepartment,
  options: { now?: Date; signal?: AbortSignal | undefined } = {},
): Promise<DepartmentPeople> {
  if (!isFinderOn()) return { status: 'off', people: [] };
  const domain = company.websiteDomain?.trim().toLowerCase();
  if (!domain) return { status: 'nobody', people: [] };
  // Everybody there is on the do-not-contact list: there is nothing worth paying for.
  if ((await findDoNotContact(`anybody@${domain}`))?.kind === 'domain') {
    return { status: 'nobody', people: [] };
  }

  return inTransaction(async (tx) => {
    await lockKey(tx, `company-people:${company.id}:${department}`);
    const now = options.now ?? new Date();
    const load = async () =>
      (
        await loadCompanyPeople(company.id, [department], daysBefore(now, PEOPLE_KEPT_DAYS), tx)
      ).filter((person) => onDomain(person.email, domain));
    const last = await loadLookup(company.id, department, tx);
    const freshDays = last?.result === 'nobody' ? NOBODY_FRESH_DAYS : PEOPLE_FRESH_DAYS;
    if (last && last.lookedUpAt > daysBefore(now, freshDays)) {
      const people = await load();
      return { status: people.length > 0 ? 'found' : 'nobody', people };
    }

    let found: FoundPerson[];
    try {
      found = await getPorts().emailFinder.findPeople({
        companyDomain: domain,
        departments: [department],
        // Anybody in HR may be the recruiter; elsewhere only those who lead are of use.
        seniorities: department === 'hr' ? [] : ['senior', 'executive'],
        limit: PEOPLE_PER_SEARCH,
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      const kind = error instanceof EmailFinderError ? error.kind : 'unavailable';
      getLogger().warn('people.search_failed', { companyId: company.id, department, kind });
      return {
        status: kind === 'limit_reached' ? 'limit_reached' : 'unavailable',
        people: await load(),
      };
    }
    const people = new Map<string, PersonToStore>();
    for (const person of found) {
      const kept = await storable(person, domain);
      if (kept && !people.has(kept.email)) people.set(kept.email, kept);
    }
    await saveLookup(tx, {
      companyId: company.id,
      department,
      people: [...people.values()],
      now,
    });
    const stored = await load();
    return { status: stored.length > 0 ? 'found' : 'nobody', people: stored };
  });
}

export interface RoleToFindFor {
  title: string;
  department: string | null;
  descriptionText: string;
}

export interface FoundForRole {
  status: 'ok' | 'off' | 'limit_reached' | 'unavailable';
  /** For each type that was looked for: the best first, then at most two others. */
  choices: Partial<Record<FoundType, Choice<CompanyPerson>[]>>;
}

/** The best person and this many others are offered for each type. */
export const ALTERNATES = 2;

function choose(
  type: FoundType,
  role: ReturnType<typeof readRole>,
  people: CompanyPerson[],
  tier: SizeTier | null,
): Choice<CompanyPerson>[] {
  if (type === 'recruiter') return chooseRecruiters(role, people);
  if (type === 'founder') return chooseFounders(people);
  return chooseHiringManagers(role, people, tier);
}

/** Whom a pitch for this role could go to, searching where nothing recent is stored. */
export async function findPeopleForRole(input: {
  role: RoleToFindFor;
  company: CompanyRef;
  tier: SizeTier | null;
  /** Default: the types a company of this size is written to at. */
  types?: FoundType[] | undefined;
  /** Addresses that already have a place on the pitch. */
  taken?: string[];
  now?: Date;
  signal?: AbortSignal | undefined;
}): Promise<FoundForRole> {
  if (!isFinderOn()) return { status: 'off', choices: {} };
  const { company, tier } = input;
  const now = input.now ?? new Date();
  const role = readRole(input.role);
  const taken = new Set(input.taken ?? []);
  const result: FoundForRole = { status: 'ok', choices: {} };
  for (const type of input.types ?? typesToFind(tier)) {
    const free = (people: CompanyPerson[]) => people.filter((person) => !taken.has(person.email));
    const departments = lookupsFor(type, role);
    // Executives found before cost nothing to look at: a CTO may be the one hiring.
    const executives =
      type === 'hiring_manager' ? await storedPeople(company, ['executive'], now) : [];
    let choices = choose(type, role, free(executives), tier);
    if (choices.length === 0 || tier !== 'small') {
      const pool = new Map(executives.map((person) => [person.id, person]));
      for (const department of departments) {
        const answer = await peopleInDepartment(company, department, {
          now,
          signal: input.signal,
        });
        for (const person of answer.people) pool.set(person.id, person);
        if (answer.status === 'limit_reached' || answer.status === 'unavailable') {
          result.status = answer.status;
        }
      }
      choices = choose(type, role, free([...pool.values()]), tier);
    }
    result.choices[type] = choices.slice(0, 1 + ALTERNATES);
    const best = choices[0];
    if (best) taken.add(best.person.email);
  }
  return result;
}

async function storedPeople(
  company: CompanyRef,
  departments: FinderDepartment[],
  now: Date,
): Promise<CompanyPerson[]> {
  const domain = company.websiteDomain?.trim().toLowerCase() ?? null;
  const people = await loadCompanyPeople(
    company.id,
    departments,
    daysBefore(now, PEOPLE_KEPT_DAYS),
  );
  return people.filter((person) => onDomain(person.email, domain));
}

/** People for one type from what is stored already. Never searches, so it costs nothing. */
export async function storedChoices(input: {
  type: FoundType;
  role: RoleToFindFor;
  company: CompanyRef;
  tier: SizeTier | null;
  taken: string[];
  now?: Date;
}): Promise<Choice<CompanyPerson>[]> {
  if (!isFinderOn()) return [];
  const departments = departmentsFor(input.type, input.role);
  const people = await storedPeople(input.company, departments, input.now ?? new Date());
  return choicesAmong(people, input).slice(0, ALTERNATES);
}

/** The departments a type is looked for in, among people who are stored already. */
function departmentsFor(type: FoundType, role: RoleToFindFor): FinderDepartment[] {
  const departments = new Set(lookupsFor(type, readRole(role)));
  if (type === 'hiring_manager') departments.add('executive');
  return [...departments];
}

/** The best first of these people for one type. */
export function choicesAmong(
  people: CompanyPerson[],
  input: { type: FoundType; role: RoleToFindFor; tier: SizeTier | null; taken: string[] },
): Choice<CompanyPerson>[] {
  const departments = departmentsFor(input.type, input.role);
  return choose(
    input.type,
    readRole(input.role),
    people.filter(
      (person) => departments.includes(person.department) && !input.taken.includes(person.email),
    ),
    input.tier,
  );
}

/** Everybody stored at these companies, by company. Never searches, so it costs nothing. */
export async function storedAt(
  companyIds: number[],
  now: Date,
): Promise<Map<number, CompanyPerson[]>> {
  return isFinderOn()
    ? loadPeopleOfCompanies(companyIds, daysBefore(now, PEOPLE_KEPT_DAYS))
    : new Map();
}

/** Somebody found at the company before, by name: saves a paid search for their address. */
export async function storedPersonNamed(
  company: CompanyRef,
  fullName: string,
  now = new Date(),
): Promise<CompanyPerson | null> {
  const person = await loadPersonByName(company.id, fullName, daysBefore(now, PEOPLE_KEPT_DAYS));
  return person && onDomain(person.email, company.websiteDomain) ? person : null;
}

/** Delete what is older than 90 days or hidden, unless a pitch uses it. Safe to run again. */
export async function runCompanyPeopleUpkeep(now = new Date()): Promise<{ deleted: number }> {
  const deleted = await deleteOldPeople(daysBefore(now, PEOPLE_KEPT_DAYS));
  if (deleted > 0) getLogger().info('people.deleted_old', { deleted });
  return { deleted };
}
