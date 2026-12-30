/**
 * Your market: what the open jobs Rolish holds say to one candidate. How many fit and since
 * when, what they pay, which skills they ask for and what one more would open, city by city.
 * Counted from postings by the rules matching uses; no AI. Their own pay is compared here, on
 * their own screen, and goes nowhere else.
 */
import { errors } from '@/lib/errors';
import { experienceYears } from '@/lib/work-years';
import { skillsAsked, type Week } from '@/modules/company-pages';
import { getCatalogue, plainTitle, type CatalogueJob } from '@/modules/job-search';
import { FAMILY_LABEL } from '@/modules/job-search/filters';
import {
  commonSkillsIn,
  namesOf,
  readSkills,
  readYears,
  requestMatchRecompute,
  roleFamilyOf,
} from '@/modules/matching';
import {
  getConfirmedProfile,
  getOwnPay,
  getPreferences,
  profileToForm,
  saveProfile,
  type OwnPay,
} from '@/modules/profile';
import { indiaCityOf, listSharedRolesById } from '@/modules/roles';
import { isChanged, type Asked } from './address';
import { withAsked } from './asked';
import {
  gainOf,
  isAtLevel,
  paySpread,
  score,
  skillDemand,
  splitYears,
  STRONG,
  trendOf,
  yearsWorked,
  type PayFound,
  type Posting,
  type SkillDemand,
  type SkillGain,
  type Wishes,
  type YearsSplit,
} from './build';

export { marketHref, type Asked } from './address';
export { readAsked } from './asked';
export { middleOf, STRONG } from './build';
export type { PayFound, PayPoint, PaySpread, SkillDemand, SkillGain, YearsSplit } from './build';
export { MIN_COMPANIES, MIN_POSTINGS } from '@/modules/pay';

const WEEKS = 12;
const GAINS = 8;
const DEMANDS = 16;
const CITIES = 9;
const COMPANIES = 8;
const EXAMPLE_SKILLS = 4;
const EXAMPLE_YEARS = 5;
const PART = 500;

export interface Widening {
  label: string;
  change: { levels?: 'wide'; cities?: string[]; isRemote?: boolean };
  postings: number;
  companies: number;
  isEnough: boolean;
}
export interface CityMarket {
  /** Null: remote. */
  city: string | null;
  fits: number;
  strong: number;
  /** The middle of stated pay there. Null: too few postings state it. */
  medianPay: number | null;
  payPostings: number;
  isChosen: boolean;
}
export interface HiringCompany {
  id: number;
  name: string;
  hasPage: boolean;
  jobs: number;
  strong: number;
  newest: number;
}

export interface Market {
  /** No profile or no preferences yet: the example shown rests on no person at all. */
  isExample: boolean;
  isChanged: boolean;
  roles: string[];
  cities: string[];
  isRemote: boolean;
  years: number | null;
  ownYears: number | null;
  /** What could be asked in their place, the most common first. */
  offered: { roles: string[]; cities: string[] };
  /** What the numbers are about: "product". Empty: the titles name no kind of work we know. */
  kinds: string[];
  fits: number;
  strong: number;
  /** The same with their own wishes, while others are tried. */
  ownFits: number | null;
  yearsSplit: YearsSplit | null;
  trend: Week[];
  readingSince: number | null;
  pay: PayFound;
  isWide: boolean;
  widenings: Widening[];
  ownPay: OwnPay;
  /** Jobs like theirs whose postings were read for skills. */
  likeCount: number;
  /** What they list, or what the example lists. */
  skills: string[];
  demand: SkillDemand[];
  gains: SkillGain[];
  cityMarkets: CityMarket[];
  hiring: HiringCompany[];
}

const isNear = (job: CatalogueJob) => job.isInIndia || job.remote !== null;

/** The titles most open jobs have, without their team or place. */
function commonTitles(jobs: CatalogueJob[]): string[] {
  const counts = new Map<string, { title: string; count: number }>();
  for (const job of jobs) {
    if (!job.family) continue;
    const title = plainTitle(job.title);
    const seen = counts.get(title.toLowerCase());
    if (seen) seen.count += 1;
    else counts.set(title.toLowerCase(), { title, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).map((each) => each.title);
}

export async function getMarket(
  userId: number,
  asked: Asked,
  { now = new Date() }: { now?: Date } = {},
): Promise<Market> {
  const [profile, own, ownPay, catalogue] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getOwnPay(userId),
    getCatalogue(now),
  ]);
  const near = catalogue.open.filter(isNear);
  const titles = commonTitles(near);
  const cityCounts = new Map<string, number>();
  for (const job of near)
    for (const city of job.cities) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  const cities = [...cityCounts].sort((a, b) => b[1] - a[1]).map(([city]) => city);

  const isExample = !profile || !own.isSaved || own.roleTitles.length === 0;
  const base = isExample
    ? {
        ...own,
        roleTitles: titles.slice(0, 1),
        locations: cities.slice(0, 1),
        isOpenToRemote: true,
      }
    : { ...own, locations: own.locations.map((place) => indiaCityOf(place) ?? place) };
  const preferences = withAsked(base, asked);
  const kindsOf = (roles: string[]) => new Set(roles.flatMap((title) => roleFamilyOf(title) ?? []));
  const families = kindsOf(preferences.roleTitles);
  // The example is of somebody who lists what such jobs name most.
  const exampleSkills = isExample
    ? skillsAsked(near.filter((job) => job.family !== null && families.has(job.family)))
        .slice(0, EXAMPLE_SKILLS)
        .map((each) => each.skill)
    : [];
  const wishes: Wishes = {
    preferences,
    skills: isExample ? exampleSkills : profile.skills.map((skill) => skill.name),
    years: asked.years ?? (isExample ? EXAMPLE_YEARS : experienceYears(profile, now)),
    minimumPayInr: isExample ? null : ownPay.minimumPayInr,
  };

  const postings = await read(
    near,
    [...new Set([...preferences.roleTitles, ...base.roleTitles])],
    wishes.skills,
  );
  const scored = postings.map((posting) => ({ posting, ...score(posting, wishes) }));
  const fits = scored.filter((each) => !each.isOutsidePreferences);
  // Like theirs in everything but pay: what a job pays must not decide which pay is counted.
  const like = scored.filter((each) => !each.isOutsideWithoutPay);
  const strongOf = (list: { score: number }[]) => list.filter((one) => one.score >= STRONG).length;

  const payOf = (wanted: Wishes['preferences'], isWide: boolean) =>
    paySpread(
      postings
        .filter(
          (posting) => !score(posting, { ...wishes, preferences: wanted }).isOutsideWithoutPay,
        )
        .map((posting) => posting.job)
        .filter((job) => isAtLevel(job, wanted.roleTitles, isWide)),
    );
  const pay = payOf(preferences, asked.isWide);
  const widenings: Widening[] = [];
  if (!pay.isEnough) {
    const tryWith = (label: string, change: Widening['change'], found: PayFound) => {
      const count = found.isEnough
        ? { postings: found.spread.points.length, companies: found.spread.companies }
        : { postings: found.postings, companies: found.companies };
      if (count.postings > pay.postings)
        widenings.push({ label, change, ...count, isEnough: found.isEnough });
    };
    if (!asked.isWide)
      tryWith('One level up and down too', { levels: 'wide' }, payOf(preferences, true));
    if (!preferences.isOpenToRemote)
      tryWith(
        'Remote jobs too',
        { isRemote: true },
        payOf({ ...preferences, isOpenToRemote: true }, asked.isWide),
      );
    for (const city of cities.filter((each) => !preferences.locations.includes(each)).slice(0, 4))
      tryWith(
        `${city} too`,
        { cities: [...preferences.locations, city] },
        payOf({ ...preferences, locations: [...preferences.locations, city] }, asked.isWide),
      );
    const wider = cities.slice(0, 6);
    tryWith(
      'The largest cities and remote',
      { cities: wider, isRemote: true, levels: 'wide' },
      payOf({ ...preferences, locations: wider, isOpenToRemote: true }, true),
    );
    widenings.sort((a, b) => Number(b.isEnough) - Number(a.isEnough) || b.postings - a.postings);
  }

  const demand = skillDemand(like.map((each) => each.posting));
  const gains = demand
    .filter((each) => !each.isOwn)
    .slice(0, GAINS * 3)
    .map((each) => gainOf(each, fits, wishes))
    .sort((a, b) => b.opens - a.opens || b.raises - a.raises || b.asked - a.asked)
    .slice(0, GAINS);

  const cityMarkets: CityMarket[] = [
    ...new Set(
      [...preferences.locations, ...countCities(postings)].filter((city) => cityCounts.has(city)),
    ),
  ]
    .slice(0, CITIES - 1)
    .map((city): string | null => city)
    .concat(null)
    .map((city) => {
      const there = {
        ...preferences,
        locations: city ? [city] : [],
        isOpenToRemote: city === null,
      };
      const fit = postings
        .map((posting) => score(posting, { ...wishes, preferences: there }))
        .filter((each) => !each.isOutsidePreferences);
      const found = payOf(there, asked.isWide);
      return {
        city,
        fits: fit.length,
        strong: strongOf(fit),
        medianPay: found.isEnough ? found.spread.median : null,
        payPostings: found.isEnough ? found.spread.points.length : found.postings,
        isChosen: city ? preferences.locations.includes(city) : preferences.isOpenToRemote,
      };
    })
    .sort((a, b) => b.fits - a.fits);

  const hiring = new Map<number, HiringCompany>();
  for (const { posting, score: points } of fits) {
    const { job } = posting;
    const one = hiring.get(job.companyId) ?? {
      id: job.companyId,
      name: job.companyName,
      hasPage: job.isCompanyReviewed,
      jobs: 0,
      strong: 0,
      newest: 0,
    };
    one.jobs += 1;
    if (points >= STRONG) one.strong += 1;
    one.newest = Math.max(one.newest, job.postedAt ?? job.firstSeenAt);
    hiring.set(job.companyId, one);
  }

  const ownYears = profile ? yearsWorked(profile.experience, now) : null;
  const years = asked.years ?? (isExample ? EXAMPLE_YEARS : ownYears);
  const hasOtherWishes = asked.roles !== null || asked.cities !== null || asked.isRemote !== null;
  return {
    isExample,
    isChanged: isChanged(asked),
    roles: preferences.roleTitles,
    cities: preferences.locations,
    isRemote: preferences.isOpenToRemote,
    years,
    ownYears,
    offered: {
      roles: [...new Set([...own.roleTitles, ...titles])].slice(0, 200),
      cities,
    },
    kinds: [...families].map((family) => (FAMILY_LABEL[family] ?? family).toLowerCase()),
    fits: fits.length,
    strong: strongOf(fits),
    ownFits:
      hasOtherWishes && !isExample
        ? postings.filter(
            (posting) => !score(posting, { ...wishes, preferences: base }).isOutsidePreferences,
          ).length
        : null,
    yearsSplit:
      years === null
        ? null
        : splitYears(
            fits.map((each) => each.posting.job),
            years,
          ),
    trend: trendOf(catalogue.jobs, families, preferences, now, WEEKS),
    readingSince: catalogue.readingSince,
    pay,
    isWide: asked.isWide,
    widenings: widenings.slice(0, 3),
    ownPay: isExample ? { minimumPayInr: null, currentPayInr: null } : ownPay,
    likeCount: like.length,
    skills: wishes.skills,
    demand: demand.slice(0, DEMANDS),
    gains,
    cityMarkets,
    hiring: [...hiring.values()]
      .sort((a, b) => b.jobs - a.jobs || b.strong - a.strong || a.name.localeCompare(b.name))
      .slice(0, COMPANIES),
  };
}

function countCities(postings: Posting[]): string[] {
  const counts = new Map<string, number>();
  for (const { job } of postings)
    for (const city of job.cities) counts.set(city, (counts.get(city) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([city]) => city);
}

/**
 * The open jobs whose title could pass for one of these, with the words of their postings read
 * once: any other is outside by the first rule of matching, whatever else it offers.
 */
async function read(near: CatalogueJob[], titles: string[], skills: string[]): Promise<Posting[]> {
  const families = new Set(titles.flatMap((title) => roleFamilyOf(title) ?? []));
  const words = titles
    .flatMap((title) => title.toLowerCase().split(/[^a-z0-9+#&]+/))
    .filter((word) => word.length > 1);
  const wanted = new Map(
    near
      .filter((job) =>
        job.family && families.size > 0
          ? families.has(job.family) ||
            titles.some((title) => !roleFamilyOf(title) && shares(job, words))
          : shares(job, words),
      )
      .map((job) => [job.id, job]),
  );
  const have = new Set(skills.flatMap(namesOf));
  const ids = [...wanted.keys()].sort((a, b) => a - b);
  const postings: Posting[] = [];
  // In parts: the texts of ten thousand jobs do not fit beside each other.
  for (let at = 0; at < ids.length; at += PART) {
    for (const role of await listSharedRolesById(ids.slice(at, at + PART))) {
      const job = wanted.get(role.id);
      if (!job) continue;
      postings.push({
        job,
        // Read below, and not needed after that.
        role: { ...role, descriptionText: '' },
        asks: readYears(role),
        reading: {
          found: readSkills(role, skills).found,
          lacking: job.skills.filter((skill) => !have.has(skill.toLowerCase())),
        },
      });
    }
  }
  return postings;
}

const shares = (job: CatalogueJob, words: string[]) =>
  words.some((word) => job.words.includes(` ${word}`));

/** Adds one skill to the confirmed profile, as they said they have it. Nothing else changes. */
export async function addOwnSkill(userId: number, input: unknown): Promise<void> {
  const skill = typeof input === 'string' ? input.trim() : '';
  // Only a skill that postings are read for: this is no way to write anything else.
  if (!skill || !commonSkillsIn(skill).includes(skill)) throw errors.validation('Pick a skill.');
  const profile = await getConfirmedProfile(userId);
  if (!profile) throw errors.validation('Confirm your profile first.');
  if (profile.skills.some((own) => namesOf(own.name).includes(skill.toLowerCase()))) return;
  const { input: form } = profileToForm(profile);
  await saveProfile(
    userId,
    { ...form, skills: [...(form.skills ?? []), { ref: null, name: skill }] },
    { onlyOver: profile.updatedAt },
  );
  await requestMatchRecompute(userId);
}
