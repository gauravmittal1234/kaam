import { z } from 'zod';
import { listMatchedCompanyIds } from '@/modules/matching';
import { listPitches } from '@/modules/pitch';
import { assertCandidate, checkedSince, employerTest, findVisibleInsider } from './access';
import {
  LANGUAGES,
  SESSION_KINDS,
  SESSION_MINUTES,
  TOPICS,
  type Language,
  type SessionMinutes,
  type Topic,
} from './constants';
import {
  loadBusy,
  loadHours,
  loadListedCompanies,
  loadListedProfiles,
  type HoursRow,
  type ProfileRow,
} from './queries';
import { indiaDateOf, slotStarts, type Busy } from './schedule';

/** Looking for an insider. Everything here is what any other candidate may see. */

interface At {
  now?: Date;
}

export interface InsiderCard {
  insiderId: number;
  firstName: string;
  roleTitle: string;
  companyId: number;
  companyName: string;
  about: string;
  topics: Topic[];
  languages: Language[];
  sessionMinutes: SessionMinutes[];
  /** The first time anyone could book, for the shortest session they offer. */
  nextFree: Date | null;
  /** The viewer has a matched role or a pitch at this company. */
  isAtYourCompany: boolean;
}

const idText = z.coerce.number().int().positive().max(2_147_483_647);
const filterSchema = z.object({
  companyId: idText.nullable().catch(null).default(null),
  topic: z.enum(TOPICS).nullable().catch(null).default(null),
  language: z.enum(LANGUAGES).nullable().catch(null).default(null),
  minutes: z.coerce
    .number()
    .refine((value) => SESSION_MINUTES.includes(value))
    .nullable()
    .catch(null)
    .default(null),
  mine: z.literal('1').nullable().catch(null).default(null),
  page: z.coerce.number().int().min(1).max(1000).catch(1).default(1),
});
export type InsiderFilters = z.infer<typeof filterSchema>;

const PAGE = 20;
/** More than this many at once needs the order to be worked out in the database. */
const MOST = 1000;

/** Companies with a matched role or a pitch of this candidate's own. */
async function ownCompanyIds(userId: number): Promise<Set<number>> {
  const [matched, pitches] = await Promise.all([
    listMatchedCompanyIds(userId),
    listPitches(userId),
  ]);
  return new Set([...matched, ...pitches.map((pitch) => pitch.companyId)]);
}

function toCard(profile: ProfileRow, nextFree: Date | null, own: Set<number>): InsiderCard {
  return {
    insiderId: profile.id,
    firstName: profile.firstName,
    roleTitle: profile.roleTitle,
    companyId: profile.companyId as number,
    companyName: profile.companyName as string,
    about: profile.about,
    topics: profile.topics,
    languages: profile.languages,
    sessionMinutes: profile.sessionMinutes,
    nextFree,
    isAtYourCompany: own.has(profile.companyId as number),
  };
}

const slotsFor = (hours: HoursRow | undefined, minutes: number, now: Date, busy: Busy[]) =>
  slotStarts({ weekly: hours?.weekly ?? [], changes: hours?.changes ?? [], minutes, now, busy });

/**
 * Insiders this candidate may see who have a free time in the coming weeks: those at
 * companies they have a match or pitch with first, then whoever is free soonest.
 */
export async function listInsiders(
  userId: number,
  filterInput: unknown,
  { now = new Date() }: At = {},
): Promise<{
  insiders: InsiderCard[];
  total: number;
  hasMore: boolean;
  filters: InsiderFilters;
  companies: { id: number; name: string }[];
}> {
  const viewer = await assertCandidate(userId);
  const filters = filterSchema.parse(filterInput ?? {});
  const since = checkedSince(now);
  const [companies, worksAt, own] = await Promise.all([
    loadListedCompanies(since, userId),
    employerTest(viewer),
    ownCompanyIds(userId),
  ]);
  const allowed = companies.filter((company) => !worksAt(company));
  const profiles = await loadListedProfiles({
    checkedSince: since,
    exceptUserId: userId,
    companyIds: allowed
      .map((company) => company.id)
      .filter((id) => filters.companyId === null || id === filters.companyId)
      .filter((id) => !filters.mine || own.has(id)),
    topic: filters.topic,
    language: filters.language,
    minutes: filters.minutes,
    limit: MOST,
  });
  const [hours, busy] = await Promise.all([
    loadHours(
      profiles.map((profile) => profile.id),
      indiaDateOf(now),
    ),
    loadBusy(
      profiles.map((profile) => profile.userId),
      now,
    ),
  ]);
  const cards = profiles
    .map((profile) => {
      const taken = busy.filter((entry) => entry.userId === profile.userId);
      const minutes = filters.minutes ?? Math.min(...profile.sessionMinutes);
      const free = slotsFor(hours.get(profile.id), minutes, now, taken)[0] ?? null;
      return toCard(profile, free, own);
    })
    .filter((card) => card.nextFree !== null)
    .sort(
      (a, b) =>
        Number(b.isAtYourCompany) - Number(a.isAtYourCompany) ||
        (a.nextFree as Date).getTime() - (b.nextFree as Date).getTime() ||
        a.insiderId - b.insiderId,
    );
  const start = (filters.page - 1) * PAGE;
  return {
    insiders: cards.slice(start, start + PAGE),
    total: cards.length,
    hasMore: cards.length > start + PAGE,
    filters,
    companies: allowed.map(({ id, name }) => ({ id, name })),
  };
}

/** How many insiders a candidate could talk to at one company. For links from other screens. */
export async function countInsidersAt(
  userId: number,
  companyId: number,
  at: At = {},
): Promise<number> {
  return (await listInsiders(userId, { companyId }, at)).total;
}

export interface InsiderDetail extends InsiderCard {
  /** Free start times by session length, as ISO instants. */
  slots: Partial<Record<number, string[]>>;
}

/** One insider's page, or null when this candidate may not see them. */
export async function getInsider(
  userId: number,
  insiderId: number,
  { now = new Date() }: At = {},
): Promise<InsiderDetail | null> {
  const viewer = await assertCandidate(userId);
  const profile = await findVisibleInsider(viewer, insiderId, now);
  if (!profile) return null;
  const [hours, busy, own] = await Promise.all([
    loadHours([profile.id], indiaDateOf(now)),
    // The viewer's own sessions count too: they cannot be in two at once.
    loadBusy([profile.userId, userId], now),
    ownCompanyIds(userId),
  ]);
  const slots = Object.fromEntries(
    SESSION_KINDS.filter((kind) => profile.sessionMinutes.includes(kind.minutes)).map((kind) => [
      kind.minutes,
      slotsFor(hours.get(profile.id), kind.minutes, now, busy).map((slot) => slot.toISOString()),
    ]),
  );
  const starts = Object.values(slots).flatMap((list) => list.slice(0, 1));
  const first = starts.sort()[0];
  return { ...toCard(profile, first ? new Date(first) : null, own), slots };
}
