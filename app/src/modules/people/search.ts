import { and, eq, gt } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { ENGAGEMENTS } from '@/lib/engagement';
import {
  getCompanyRole,
  listCompanyRoles,
  mayReadApplicants,
  type CompanyRoleDetail,
  type HiringActor,
} from '@/modules/hiring';
import { listShownVouches } from '@/modules/growth';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { INDIA_CITIES } from '@/modules/roles';
import { isKnownPlace } from '@/modules/roles/known-place';
import { cardOf, namesOf } from './card';
import { fitOf, isRelated, metCount, type AskingRole } from './fit';
import { loadFindable, type FoundPerson } from './gate';
import { peopleViews } from './schema';
import { PEOPLE_SHOWN, type Fit, type PersonCard } from './types';

import type { PeopleFilters } from './filters';

/**
 * Searching the people who chose to be found, against one open role of the caller's company. The
 * company comes from the guard, the people from `gate.ts`, and what is shown of them from `card.ts`.
 */

type Query = Record<string, string | string[] | undefined>;
const one = (value: Query[string]) => (Array.isArray(value) ? value[0] : value);
const whole = (value: Query[string], max: number) => {
  const raw = one(value);
  return raw && /^\d{1,3}$/.test(raw) && Number(raw) <= max ? Number(raw) : null;
};

const placeFrom = (value: string | undefined) => (value && isKnownPlace(value) ? value : null);

/** From the address. Only choices we offer are read, so nothing personal can be put in it. */
export function peopleFiltersFrom(query: Query, roleSkills: string[]): PeopleFilters {
  const wanted = [query.skill ?? []].flat().map((skill) => skill.toLowerCase());
  return {
    work: ENGAGEMENTS.find((kind) => kind === one(query.work)) ?? null,
    minYears: whole(query.years, 40) || null,
    city: placeFrom(one(query.city)),
    isRemote: one(query.remote) === '1',
    skills: roleSkills.filter((skill) => wanted.includes(skill.toLowerCase())),
    maxNotice: whole(query.notice, 365),
  };
}

export interface FoundCard {
  key: string;
  card: PersonCard;
  fit: Fit;
}

const matches = ({ card, fit }: FoundCard, filters: PeopleFilters) =>
  (filters.work === null || card.engagements.includes(filters.work)) &&
  (filters.minYears === null || (card.years ?? -1) >= filters.minYears) &&
  (filters.city === null || card.city === filters.city || card.places.includes(filters.city)) &&
  (!filters.isRemote || card.isOpenToRemote) &&
  filters.skills.every((name) => fit.skills.some((skill) => skill.name === name && skill.has)) &&
  (filters.maxNotice === null ||
    (card.noticeDays !== null && card.noticeDays <= filters.maxNotice));

const askingOf = (role: CompanyRoleDetail): AskingRole | null =>
  role.posted && role.isOpen
    ? {
        title: role.title,
        engagement: role.engagement,
        workMode: role.posted.workMode,
        places: role.places.length > 0 ? role.places : [role.posted.location],
        skills: role.posted.skills,
        experienceMinYears: role.posted.experienceMinYears,
        experienceMaxYears: role.posted.experienceMaxYears,
      }
    : null;

/** The role, when it is theirs, was posted here and is open. The same answer for anything else. */
export async function askingRole(actor: HiringActor, roleId: number): Promise<AskingRole> {
  const role = await getCompanyRole(actor, roleId);
  const asking = role && askingOf(role);
  if (!asking) throw errors.notFound('That open role was not found.');
  return asking;
}

/** What the search shows of somebody the gate let through. */
export async function toFound(
  person: FoundPerson,
  role: AskingRole,
  now: Date,
): Promise<FoundCard | null> {
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(person.userId),
    getPreferences(person.userId),
  ]);
  if (!profile) return null;
  const vouches = await listShownVouches(
    [person.userId],
    new Map([[person.userId, namesOf(profile)]]),
  );
  const card = {
    ...cardOf(profile, preferences, { isNoticeShown: person.isNoticeShown, now }),
    ...(vouches.has(person.userId) ? { vouches: vouches.get(person.userId) } : {}),
  };
  return { key: person.key, card, fit: fitOf(card, role) };
}

/** Roles a search can start from: posted here, and open. */
export async function listSearchRoles(actor: HiringActor) {
  return (await listCompanyRoles(actor))
    .filter((role) => role.isOpen && role.isEditable)
    .map(({ roleId, title, places }) => ({ roleId, title, places }));
}

export interface PeopleList {
  role: AskingRole;
  people: FoundCard[];
  /** Before the filters. */
  everyone: number;
  /** After them, when more than one page of people is left. */
  total: number;
  /** Places among them, for the filter. */
  cities: string[];
}

/** Cities in India first, then the rest by letter. */
function placesOf(found: FoundCard[]): string[] {
  const places = [
    ...new Set(found.flatMap(({ card }) => [...(card.city ? [card.city] : []), ...card.places])),
  ].sort();
  const inIndia = INDIA_CITIES.filter((city) => places.includes(city));
  return [...inIndia, ...places.filter((place) => !inIndia.some((city) => city === place))];
}

const AT_ONCE = 8;

export async function findPeople(
  actor: HiringActor,
  roleId: number,
  query: Query,
  { now = new Date() }: { now?: Date } = {},
): Promise<PeopleList> {
  const role = await askingRole(actor, roleId);
  if (!(await mayReadApplicants(actor))) {
    return { role, people: [], everyone: 0, total: 0, cities: [] };
  }
  const found: FoundCard[] = [];
  const open = await loadFindable(actor.companyId, roleId, { now });
  for (let at = 0; at < open.length; at += AT_ONCE) {
    const part = await Promise.all(
      open.slice(at, at + AT_ONCE).map((person) => toFound(person, role, now)),
    );
    for (const each of part) if (each && isRelated(each.fit)) found.push(each);
  }
  const filters = peopleFiltersFrom(query, role.skills);
  // `sort` keeps the order of equals: whoever turned it on last comes first among them.
  const people = found
    .filter((each) => matches(each, filters))
    .sort((a, b) => metCount(b.fit) - metCount(a.fit));
  await logView(actor, { roleId, kind: 'search', resultCount: people.length }, now);
  return {
    role,
    people: people.slice(0, PEOPLE_SHOWN),
    everyone: found.length,
    total: people.length,
    cities: placesOf(found),
  };
}

const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isPersonKey = (raw: unknown): raw is string =>
  typeof raw === 'string' && KEY.test(raw);

/** One person, opened. Null when they cannot be shown, whatever the reason: it is never told. */
export async function openPerson(
  actor: HiringActor,
  roleId: number,
  key: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<FoundCard | null> {
  if (!isPersonKey(key) || !(await mayReadApplicants(actor))) return null;
  const role = await askingRole(actor, roleId);
  const [person] = await loadFindable(actor.companyId, roleId, { now, key });
  if (!person) return null;
  const found = await toFound(person, role, now);
  if (found) await logView(actor, { roleId, kind: 'open', candidateUserId: person.userId }, now);
  return found;
}

const QUIET_MS = 60 * 60 * 1000;

/** Who looked at whom, by number only. The same look within the hour is one look. */
async function logView(
  actor: HiringActor,
  view: {
    roleId: number;
    kind: 'search' | 'open';
    candidateUserId?: number;
    resultCount?: number;
  },
  now: Date,
): Promise<void> {
  const [recent] = await getDb()
    .select({ id: peopleViews.id })
    .from(peopleViews)
    .where(
      and(
        eq(peopleViews.viewerUserId, actor.userId),
        gt(peopleViews.createdAt, new Date(now.getTime() - QUIET_MS)),
        eq(peopleViews.roleId, view.roleId),
        eq(peopleViews.kind, view.kind),
        view.candidateUserId ? eq(peopleViews.candidateUserId, view.candidateUserId) : undefined,
      ),
    )
    .limit(1);
  if (recent) return;
  await getDb()
    .insert(peopleViews)
    .values({
      ...view,
      companyId: actor.companyId,
      viewerUserId: actor.userId,
      createdAt: now,
    });
}
